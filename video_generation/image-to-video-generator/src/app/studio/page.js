"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import toast, { Toaster } from "react-hot-toast";
import { motion } from "framer-motion";
import { FiUpload, FiZap, FiRefreshCw, FiDownload, FiLoader, FiImage, FiLink } from "react-icons/fi";

import Footer from "@/components/Footer";
import ReelPlayer from "@/components/ReelPlayer";
import { CAMERA_LIST, CAMERA_MOVES, STYLE_LIST, buildShotPlan, getStyle } from "@/lib/shotPresets";
import { ENGINE_LIST } from "@/lib/config";
import { getShotCreditCost } from "@/lib/pricing";
import { downloadMedia } from "@/lib/utils";

const ASPECTS = ["9:16", "16:9", "1:1", "4:3", "3:4"];
const RESOLUTIONS = ["480p", "720p", "1080p"];
const DURATIONS = [4, 6, 8];

export default function Studio() {
  const { data: session, status } = useSession();

  const [imageUrl, setImageUrl] = useState("");
  const [imagePreview, setImagePreview] = useState("");
  const [uploading, setUploading] = useState(false);
  const [urlInput, setUrlInput] = useState("");

  const [prompt, setPrompt] = useState("");
  const [style, setStyle] = useState("punchy");
  const [cameraPlan, setCameraPlan] = useState(getStyle("punchy").shots);
  const [engine, setEngine] = useState("veo31");
  const [model, setModel] = useState("fast");
  const [aspectRatio, setAspectRatio] = useState("9:16");
  const [resolution, setResolution] = useState("720p");
  const [secondsPerShot, setSecondsPerShot] = useState(getStyle("punchy").secondsPerShot);
  const [shotCount, setShotCount] = useState(getStyle("punchy").shots.length);

  const [reel, setReel] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const fileRef = useRef(null);
  const pollRef = useRef(null);

  const engineMeta = useMemo(
    () => ENGINE_LIST.find((e) => e.id === engine) || ENGINE_LIST[0],
    [engine]
  );

  // When the style changes, load its default pacing + shot plan.
  useEffect(() => {
    const preset = getStyle(style);
    setSecondsPerShot(preset.secondsPerShot);
    setShotCount(preset.shots.length);
  }, [style]);

  // Rebuild the plan whenever the style or the shot count changes.
  useEffect(() => {
    setCameraPlan(buildShotPlan({ style, shotCount }));
  }, [style, shotCount]);

  const cost = useMemo(
    () => getShotCreditCost(engine, model, resolution) * Math.max(1, cameraPlan.length),
    [engine, model, resolution, cameraPlan.length]
  );

  const credits = session?.user?.credits ?? 0;

  const syncReel = useCallback(async (reelId) => {
    const res = await fetch(`/api/reels/${reelId}/sync`, { method: "POST" });
    if (!res.ok) return null;
    return res.json();
  }, []);

  const startPolling = useCallback(
    (reelId) => {
      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = setInterval(async () => {
        try {
          const updated = await syncReel(reelId);
          if (!updated) return;
          setReel(updated);
          if (updated.status !== "processing") {
            clearInterval(pollRef.current);
            pollRef.current = null;
            toast.success(
              updated.status === "completed"
                ? "Reel complete — all shots rendered"
                : "Reel finished with some failed shots"
            );
          }
        } catch {
          /* keep polling */
        }
      }, 6000);
    },
    [syncReel]
  );

  useEffect(() => () => pollRef.current && clearInterval(pollRef.current), []);

  const handleFile = async (file) => {
    if (!file) return;
    setUploading(true);
    setImagePreview(URL.createObjectURL(file));

    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: form });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error || "Upload failed");

      const url = data.url || data.file_url || data.fileUrl || data.data?.url || data.public_url;
      if (!url) throw new Error("Upload response did not include a URL");

      setImageUrl(url);
      toast.success("Image uploaded");
    } catch (error) {
      toast.error(error.message);
      setImagePreview("");
    } finally {
      setUploading(false);
    }
  };

  const handleUseUrl = () => {
    if (!urlInput.trim()) return;
    setImageUrl(urlInput.trim());
    setImagePreview(urlInput.trim());
  };

  const cycleCamera = (index) => {
    setCameraPlan((plan) => {
      const next = [...plan];
      const currentId = next[index];
      const currentPos = CAMERA_LIST.findIndex((c) => c.id === currentId);
      next[index] = CAMERA_LIST[(currentPos + 1) % CAMERA_LIST.length].id;
      return next;
    });
  };

  const handleGenerate = async () => {
    if (!imageUrl) return toast.error("Upload an image or paste an image URL first");
    if (credits < cost) return toast.error(`Not enough credits — this reel costs ${cost}`);

    setSubmitting(true);
    try {
      const res = await fetch("/api/reels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceImage: imageUrl,
          prompt,
          engine,
          model,
          style,
          aspectRatio,
          resolution,
          secondsPerShot,
          cameraOverride: cameraPlan,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Generation failed");

      setReel(data);
      toast.success(`${data.shots.length} shots submitted`);
      startPolling(data.id);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSubmitting(false);
    }
  };

  const retryShot = async (shotId) => {
    if (!reel) return;
    try {
      const res = await fetch(`/api/reels/${reel.id}/shots/${shotId}/retry`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Retry failed");
      setReel(data);
      toast.success("Shot re-submitted");
      startPolling(data.id);
    } catch (error) {
      toast.error(error.message);
    }
  };

  if (status === "loading") {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-bg-page">
        <FiLoader className="animate-spin text-primary text-2xl" />
      </div>
    );
  }

  if (status !== "authenticated") {
    return (
      <div className="min-h-dvh flex flex-col bg-bg-page">
        <Toaster position="top-right" />
        <main className="flex-1 flex items-center justify-center px-6">
          <div className="max-w-md w-full bg-bg-card border border-divider rounded-2xl p-8 text-center space-y-4">
            <div className="text-4xl">⚡</div>
            <h1 className="text-xl font-black text-primary-text">Sign in to cut your first reel</h1>
            <p className="text-xs text-secondary-text leading-relaxed">
              PunchCut turns one image into a storyboard of punchy shots. Sign in to upload, generate and keep
              your reels in a private gallery.
            </p>
            <Link
              href="/login?next=/studio"
              className="inline-block bg-primary text-white px-6 py-2.5 rounded-full text-sm font-bold hover:bg-primary-hover transition-all"
            >
              Sign in
            </Link>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-dvh flex flex-col bg-bg-page text-primary-text">
      <Toaster position="top-right" />

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 py-8 sm:px-6 lg:px-8 grid gap-6 lg:grid-cols-[380px_1fr]">
        {/* ---------------- Controls ---------------- */}
        <section className="space-y-5 bg-bg-card border border-divider rounded-2xl p-5 h-fit">
          <div>
            <h2 className="text-sm font-black uppercase tracking-widest text-primary mb-3 flex items-center gap-2">
              <FiImage /> 1 · Source image
            </h2>

            <div
              onClick={() => fileRef.current?.click()}
              className="relative border-2 border-dashed border-divider rounded-xl h-44 flex flex-col items-center justify-center cursor-pointer hover:border-primary transition-colors overflow-hidden bg-bg-page/40"
            >
              {imagePreview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={imagePreview} alt="source" className="w-full h-full object-cover" />
              ) : (
                <>
                  <FiUpload className="text-xl text-secondary-text mb-2" />
                  <span className="text-xs font-semibold text-secondary-text">
                    {uploading ? "Uploading…" : "Click to upload"}
                  </span>
                  <span className="text-[10px] text-secondary-text/70 mt-1">JPG / PNG, one hero frame</span>
                </>
              )}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => handleFile(e.target.files?.[0])}
            />

            <div className="mt-3 flex gap-2">
              <input
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="…or paste an image URL"
                className="flex-1 bg-bg-page border border-divider rounded-lg px-3 py-2 text-xs outline-none focus:border-primary"
              />
              <button
                onClick={handleUseUrl}
                className="px-3 rounded-lg bg-bg-elevated border border-divider hover:border-primary transition-colors"
                title="Use this URL"
              >
                <FiLink size={14} />
              </button>
            </div>
          </div>

          <div>
            <h2 className="text-sm font-black uppercase tracking-widest text-primary mb-3">
              2 · What should happen
            </h2>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={3}
              placeholder="e.g. a streetwear model turning to camera, neon rain, city lights"
              className="w-full bg-bg-page border border-divider rounded-lg px-3 py-2 text-xs outline-none focus:border-primary resize-none"
            />
          </div>

          <div>
            <h2 className="text-sm font-black uppercase tracking-widest text-primary mb-3">3 · Style</h2>
            <div className="grid grid-cols-2 gap-2">
              {STYLE_LIST.map((preset) => (
                <button
                  key={preset.id}
                  onClick={() => setStyle(preset.id)}
                  className={`text-left rounded-lg border px-3 py-2 transition-all ${
                    style === preset.id
                      ? "border-primary bg-primary/10"
                      : "border-divider hover:border-primary/50"
                  }`}
                >
                  <div className="text-xs font-bold">
                    {preset.emoji} {preset.label}
                  </div>
                  <div className="text-[10px] text-secondary-text">{preset.tagline}</div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <h2 className="text-sm font-black uppercase tracking-widest text-primary mb-3">4 · Shot plan</h2>
            <div className="flex flex-wrap gap-1.5 mb-3">
              {cameraPlan.map((cam, i) => {
                const move = CAMERA_MOVES[cam];
                return (
                  <button
                    key={`${cam}-${i}`}
                    onClick={() => cycleCamera(i)}
                    title="Click to change this camera move"
                    className="flex items-center gap-1 rounded-full border border-divider bg-bg-page px-2.5 py-1 text-[10px] font-bold hover:border-primary transition-colors"
                  >
                    <span className="text-primary">{i + 1}</span>
                    {move.emoji} {move.label}
                  </button>
                );
              })}
            </div>

            <label className="block text-[10px] font-bold uppercase tracking-widest text-secondary-text mb-1">
              Shots: {cameraPlan.length}
            </label>
            <input
              type="range"
              min={1}
              max={6}
              value={cameraPlan.length}
              onChange={(e) => setShotCount(Number(e.target.value))}
              className="w-full accent-[var(--color-primary)]"
            />
            <p className="text-[10px] text-secondary-text mt-1">
              Changing count re-picks moves from the full camera library.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-widest text-secondary-text mb-1">
                Engine
              </label>
              <select
                value={engine}
                onChange={(e) => {
                  setEngine(e.target.value);
                  const meta = ENGINE_LIST.find((x) => x.id === e.target.value);
                  if (meta && !meta.models.some((m) => m.id === model)) setModel(meta.models[0].id);
                }}
                className="w-full bg-bg-page border border-divider rounded-lg px-2 py-2 text-xs outline-none focus:border-primary"
              >
                {ENGINE_LIST.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-widest text-secondary-text mb-1">
                Quality
              </label>
              <select
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full bg-bg-page border border-divider rounded-lg px-2 py-2 text-xs outline-none focus:border-primary"
              >
                {engineMeta.models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-widest text-secondary-text mb-1">
                Aspect
              </label>
              <select
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value)}
                className="w-full bg-bg-page border border-divider rounded-lg px-2 py-2 text-xs outline-none focus:border-primary"
              >
                {ASPECTS.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-widest text-secondary-text mb-1">
                Resolution
              </label>
              <select
                value={resolution}
                onChange={(e) => setResolution(e.target.value)}
                className="w-full bg-bg-page border border-divider rounded-lg px-2 py-2 text-xs outline-none focus:border-primary"
              >
                {RESOLUTIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-widest text-secondary-text mb-1">
              Seconds per shot
            </label>
            <div className="flex gap-2">
              {DURATIONS.map((d) => (
                <button
                  key={d}
                  onClick={() => setSecondsPerShot(d)}
                  className={`flex-1 rounded-lg border py-1.5 text-xs font-bold transition-all ${
                    secondsPerShot === d
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-divider text-secondary-text hover:border-primary/50"
                  }`}
                >
                  {d}s
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-divider pt-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-secondary-text">Cost</span>
              <span className="font-black">
                {cost} credits{" "}
                <span className="text-secondary-text font-normal">
                  ({cameraPlan.length} × {getShotCreditCost(engine, model, resolution)})
                </span>
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-secondary-text">Balance</span>
              <span className={`font-black ${credits < cost ? "text-red-500" : "text-emerald-500"}`}>
                {credits}
              </span>
            </div>
            <button
              onClick={handleGenerate}
              disabled={submitting || uploading || !imageUrl}
              className="w-full flex items-center justify-center gap-2 bg-primary text-white rounded-full py-3 text-sm font-black uppercase tracking-wide hover:bg-primary-hover disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-lg shadow-primary/20"
            >
              {submitting ? <FiLoader className="animate-spin" /> : <FiZap />}
              {submitting ? "Submitting…" : `Generate ${cameraPlan.length} shots`}
            </button>
          </div>
        </section>

        {/* ---------------- Storyboard ---------------- */}
        <section className="space-y-5">
          {!reel ? (
            <div className="h-full min-h-[420px] border border-dashed border-divider rounded-2xl flex flex-col items-center justify-center text-center px-8 gap-3">
              <div className="text-5xl">🎬</div>
              <h3 className="text-lg font-black">Your storyboard shows up here</h3>
              <p className="text-xs text-secondary-text max-w-sm leading-relaxed">
                Pick a style, hit generate, and every shot renders in parallel. Completed shots play back to
                back here so you can feel the cut before you export.
              </p>
            </div>
          ) : (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
              <div className="grid gap-5 md:grid-cols-[280px_1fr]">
                <ReelPlayer reel={reel} className="aspect-[9/16]" />

                <div className="space-y-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-widest ${
                        reel.status === "completed"
                          ? "bg-emerald-500/15 text-emerald-500"
                          : reel.status === "failed"
                          ? "bg-red-500/15 text-red-500"
                          : "bg-primary/15 text-primary"
                      }`}
                    >
                      {reel.status}
                    </span>
                    <span className="text-[10px] font-bold text-secondary-text uppercase tracking-widest">
                      {reel.engine} · {reel.model} · {reel.aspectRatio} · {reel.resolution}
                    </span>
                  </div>

                  {reel.prompt && <p className="text-xs text-secondary-text">{reel.prompt}</p>}

                  {reel.status === "processing" && (
                    <div className="flex items-center gap-2 text-xs text-primary">
                      <FiLoader className="animate-spin" /> Rendering shots — this page updates automatically
                    </div>
                  )}

                  <button
                    onClick={async () => {
                      const updated = await syncReel(reel.id);
                      if (updated) setReel(updated);
                    }}
                    className="flex items-center gap-2 text-[11px] font-bold text-secondary-text hover:text-primary transition-colors"
                  >
                    <FiRefreshCw size={12} /> Refresh now
                  </button>

                  <div className="flex flex-wrap gap-2 pt-1">
                    {reel.shots
                      .filter((s) => s.status === "completed")
                      .map((s, i) => (
                        <button
                          key={s.id}
                          onClick={() => downloadMedia(s.videoUrl, `punchcut-shot-${i + 1}.mp4`)}
                          className="flex items-center gap-1.5 rounded-full border border-divider px-3 py-1.5 text-[10px] font-bold hover:border-primary transition-colors"
                        >
                          <FiDownload size={11} /> Shot {s.index + 1}
                        </button>
                      ))}
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {reel.shots.map((shot) => (
                  <div
                    key={shot.id}
                    className="bg-bg-card border border-divider rounded-xl overflow-hidden flex flex-col"
                  >
                    <div className="relative aspect-video bg-black">
                      {shot.status === "completed" && shot.videoUrl ? (
                        <video
                          src={shot.videoUrl}
                          className="w-full h-full object-cover"
                          muted
                          loop
                          playsInline
                          autoPlay
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[10px] text-secondary-text">
                          {shot.status === "failed" ? "Failed" : <FiLoader className="animate-spin" />}
                        </div>
                      )}
                      <span className="absolute top-2 left-2 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-black text-white">
                        #{shot.index + 1}
                      </span>
                    </div>

                    <div className="p-3 space-y-2">
                      <div className="text-xs font-bold">
                        {CAMERA_MOVES[shot.camera]?.emoji} {CAMERA_MOVES[shot.camera]?.label || shot.camera}
                      </div>
                      <p className="text-[10px] text-secondary-text line-clamp-2">{shot.prompt}</p>

                      {shot.status === "failed" && (
                        <button
                          onClick={() => retryShot(shot.id)}
                          className="flex items-center gap-1 text-[10px] font-bold text-primary hover:underline"
                        >
                          <FiRefreshCw size={11} /> Retry shot
                        </button>
                      )}
                      {shot.error && <p className="text-[10px] text-red-500 line-clamp-2">{shot.error}</p>}
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          )}
        </section>
      </main>

      <Footer />
    </div>
  );
}
