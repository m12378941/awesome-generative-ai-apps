import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import config from "@/lib/config";

/** Uploads the source image to MuAPI so image-to-video models can fetch it. */
export async function POST(req) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return new NextResponse("Unauthorized", { status: 401 });
    }

    const formData = await req.formData();
    const file = formData.get("file");
    if (!file) return new NextResponse("No file provided", { status: 400 });

    const apiKey =
      process.env.MUAPI_API_KEY ||
      process.env.VEO31_API_KEY ||
      process.env.SEEDANCE_API_KEY ||
      process.env.WAN27_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { error: "No MuAPI key configured — paste a public image URL instead." },
        { status: 400 }
      );
    }

    const muapiForm = new FormData();
    muapiForm.append("file", file);

    const response = await fetch(config.ai.uploadEndpoint, {
      method: "POST",
      headers: { "x-api-key": apiKey },
      body: muapiForm,
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`MuAPI upload failed: ${response.status} ${text.slice(0, 200)}`);
    }

    return NextResponse.json(await response.json());
  } catch (error) {
    console.error("[UPLOAD_ERROR]", error);
    return NextResponse.json({ error: error.message || "Internal Error" }, { status: 500 });
  }
}
