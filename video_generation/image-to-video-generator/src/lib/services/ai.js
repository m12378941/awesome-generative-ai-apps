import { prisma } from "@/lib/prisma";
import { UserService } from "./user";
import config, { resolveEngine } from "@/lib/config";
import { buildShotPlan, buildShotPrompt, getStyle } from "@/lib/shotPresets";
import { getShotCreditCost, getReelCreditCost } from "@/lib/pricing";

const SHOT_INCLUDE = { shots: { orderBy: { index: "asc" } } };

/**
 * Turn one image into a reel: a reel is a storyboard of shots, each shot is a
 * separate image-to-video call with its own camera move, submitted in parallel.
 */
export const AIService = {
  /** Cost preview for the studio UI. */
  quote({ engine = "veo31", model, resolution = "720p", style = "punchy", shotCount }) {
    const { engineId, modelId } = resolveEngine(engine, model);
    const plan = buildShotPlan({ style, shotCount });
    const perShot = getShotCreditCost(engineId, modelId, resolution);
    return {
      engine: { id: engineId, model: modelId },
      shots: plan,
      shotCount: plan.length,
      perShot,
      total: getReelCreditCost({
        engine: engineId,
        model: modelId,
        resolution,
        shotCount: plan.length,
      }),
    };
  },

  async createReel(userId, params) {
    const {
      sourceImage,
      prompt = "",
      engine = "veo31",
      model,
      style = "punchy",
      aspectRatio = "9:16",
      resolution = "720p",
      secondsPerShot,
      shotCount,
      cameraOverride = [],
      title,
    } = params;

    if (!sourceImage) throw new Error("An image is required");

    const preset = getStyle(style);
    const seconds = parseInt(secondsPerShot, 10) || preset.secondsPerShot;
    const plan = buildShotPlan({ style, shotCount, cameraOverride });
    const { engineId, modelId } = resolveEngine(engine, model);
    const perShot = getShotCreditCost(engineId, modelId, resolution);
    const cost = perShot * plan.length;

    await UserService.deductCredits(userId, cost);

    const reel = await prisma.reel.create({
      data: {
        userId,
        title: title || null,
        prompt,
        sourceImage,
        engine: engineId,
        model: modelId,
        style,
        aspectRatio,
        resolution,
        secondsPerShot: seconds,
        creditCost: cost,
        status: "processing",
        shots: {
          create: plan.map((camera, index) => ({
            index,
            camera,
            prompt: buildShotPrompt({
              prompt,
              camera,
              pacing: preset.pacing,
              secondsPerShot: seconds,
            }),
            status: "submitted",
          })),
        },
      },
      include: SHOT_INCLUDE,
    });

    // Fire every shot at once — they render in parallel upstream.
    let failed = 0;
    await Promise.all(
      reel.shots.map(async (shot) => {
        const ok = await this.submitShot(shot, reel);
        if (!ok) failed += 1;
      })
    );

    // Refund the shots that never made it to the API.
    if (failed > 0) {
      await UserService.addCredits(userId, perShot * failed);
      await prisma.reel.update({
        where: { id: reel.id },
        data: { creditCost: Math.max(0, cost - perShot * failed) },
      });
    }

    await this.refreshReelStatus(reel.id);

    if (failed === plan.length) {
      throw new Error(
        "Could not submit any shot. Check your MuAPI key, or see the shot errors in the storyboard."
      );
    }

    return prisma.reel.findUnique({ where: { id: reel.id }, include: SHOT_INCLUDE });
  },

  /** Submit a single shot to MuAPI. Returns true when accepted. */
  async submitShot(shot, reelOverride) {
    const reel = reelOverride || (await prisma.reel.findUnique({ where: { id: shot.reelId } }));
    const { endpoint, apiKey } = resolveEngine(reel.engine, reel.model);

    if (!apiKey) {
      await prisma.shot.update({
        where: { id: shot.id },
        data: { status: "failed", error: "MUAPI_API_KEY is not configured" },
      });
      return false;
    }

    const webhookUrl = config.auth.webhookUrl
      ? `${config.auth.webhookUrl}/api/webhook/muapi`
      : null;

    const payload = {
      prompt: shot.prompt,
      image_url: reel.sourceImage,
      duration: reel.secondsPerShot,
      aspect_ratio: reel.aspectRatio,
    };

    if (reel.resolution && reel.engine !== "seedance") {
      payload.resolution = reel.resolution;
    }

    const url = webhookUrl ? `${endpoint}?webhook=${encodeURIComponent(webhookUrl)}` : endpoint;

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": apiKey },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const text = await res.text();
        await prisma.shot.update({
          where: { id: shot.id },
          data: { status: "failed", error: `API ${res.status}: ${text.slice(0, 200)}` },
        });
        return false;
      }

      const data = await res.json();
      const requestId = data.request_id || data.id;

      if (!requestId) {
        await prisma.shot.update({
          where: { id: shot.id },
          data: { status: "failed", error: "No request_id returned by API" },
        });
        return false;
      }

      await this.attachRequestId(shot.id, requestId);
      return true;
    } catch (error) {
      await prisma.shot.update({
        where: { id: shot.id },
        data: { status: "failed", error: error.message },
      });
      return false;
    }
  },

  /** request_id is unique — if a retry reuses an id, clear the old one first. */
  async attachRequestId(shotId, requestId) {
    await prisma.shot.updateMany({
      where: { requestId },
      data: { requestId: null },
    });
    await prisma.shot.update({
      where: { id: shotId },
      data: { requestId, status: "processing", error: null },
    });
  },

  /** Poll MuAPI for one shot (used in local dev where there is no webhook URL). */
  async syncShot(shotId) {
    const shot = await prisma.shot.findUnique({ where: { id: shotId } });
    if (!shot || !shot.requestId) return null;

    const reel = await prisma.reel.findUnique({ where: { id: shot.reelId } });
    const { apiKey } = resolveEngine(reel.engine, reel.model);
    if (!apiKey) return null;

    try {
      const res = await fetch(config.ai.pollEndpoint(shot.requestId), {
        headers: { "x-api-key": apiKey },
        cache: "no-store",
      });
      if (!res.ok) return null;
      const data = await res.json();
      return this.processResult(shot.requestId, data);
    } catch {
      return null;
    }
  },

  /** Sync every pending shot of a reel. */
  async syncReel(reelId, userId) {
    const reel = await prisma.reel.findUnique({ where: { id: reelId }, include: SHOT_INCLUDE });
    if (!reel || (userId && reel.userId !== userId)) return null;

    const pending = reel.shots.filter(
      (s) => (s.status === "processing" || s.status === "submitted") && s.requestId
    );

    await Promise.all(pending.map((s) => this.syncShot(s.id)));
    await this.refreshReelStatus(reelId);

    return prisma.reel.findUnique({ where: { id: reelId }, include: SHOT_INCLUDE });
  },

  /** Shared by the webhook and the poller. */
  async processResult(requestId, result) {
    const shot = await prisma.shot.findUnique({ where: { requestId } });
    if (!shot) return null;
    if (shot.status === "completed") return shot;

    const status = result?.status || result?.state;
    const outputs = result?.outputs || [];
    const videoUrl =
      outputs[0] ||
      (typeof result?.output === "string" ? result.output : null) ||
      result?.output?.video ||
      result?.output?.url ||
      null;

    if (result?.error || status === "failed") {
      await prisma.shot.update({
        where: { id: shot.id },
        data: { status: "failed", error: result?.error || "Generation failed" },
      });
      await this.refundShot(shot);
      await this.refreshReelStatus(shot.reelId);
      return prisma.shot.findUnique({ where: { id: shot.id } });
    }

    if (videoUrl && (status === "completed" || status === "succeeded" || status === undefined)) {
      await prisma.shot.update({
        where: { id: shot.id },
        data: { status: "completed", videoUrl, error: null },
      });
      await this.refreshReelStatus(shot.reelId);
      return prisma.shot.findUnique({ where: { id: shot.id } });
    }

    return shot;
  },

  async refundShot(shot) {
    const reel = await prisma.reel.findUnique({ where: { id: shot.reelId } });
    const perShot = getShotCreditCost(reel.engine, reel.model, reel.resolution);
    await UserService.addCredits(reel.userId, perShot);
    await prisma.reel.update({ where: { id: reel.id }, data: { creditCost: { decrement: perShot } } });
  },

  /** Retry one failed shot (charges for that shot again). */
  async retryShot(userId, shotId) {
    const shot = await prisma.shot.findUnique({ where: { id: shotId } });
    if (!shot) throw new Error("Shot not found");

    const reel = await prisma.reel.findUnique({ where: { id: shot.reelId } });
    if (reel.userId !== userId) throw new Error("Not your shot");

    const perShot = getShotCreditCost(reel.engine, reel.model, reel.resolution);
    await UserService.deductCredits(userId, perShot);
    await prisma.reel.update({ where: { id: reel.id }, data: { creditCost: { increment: perShot } } });

    await prisma.shot.update({
      where: { id: shot.id },
      data: { status: "submitted", error: null },
    });

    const ok = await this.submitShot(shot, reel);
    if (!ok) {
      await UserService.addCredits(userId, perShot);
    } else {
      await prisma.reel.update({ where: { id: reel.id }, data: { status: "processing" } });
    }

    return prisma.reel.findUnique({ where: { id: reel.id }, include: SHOT_INCLUDE });
  },

  async refreshReelStatus(reelId) {
    const reel = await prisma.reel.findUnique({ where: { id: reelId }, include: SHOT_INCLUDE });
    if (!reel) return null;

    const done = reel.shots.filter((s) => s.status === "completed").length;
    const failed = reel.shots.filter((s) => s.status === "failed").length;
    const total = reel.shots.length;

    let status = "processing";
    if (failed === total) status = "failed";
    else if (done + failed === total) status = done > 0 ? (failed > 0 ? "partial" : "completed") : "failed";

    return prisma.reel.update({ where: { id: reelId }, data: { status } });
  },

  async listReels(userId) {
    return prisma.reel.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      include: SHOT_INCLUDE,
    });
  },

  async getReel(reelId, userId) {
    return prisma.reel.findFirst({ where: { id: reelId, userId }, include: SHOT_INCLUDE });
  },

  async deleteReel(reelId, userId) {
    const reel = await prisma.reel.findFirst({ where: { id: reelId, userId } });
    if (!reel) throw new Error("Reel not found");
    await prisma.reel.delete({ where: { id: reelId } });
    return true;
  },
};

export default AIService;
