import { NextResponse } from "next/server";
import { AIService } from "@/lib/services/ai";

/**
 * MuAPI calls this when a shot finishes rendering.
 * Payload: { id, status, outputs: [videoUrl], error }
 */
export async function POST(req) {
  try {
    const data = await req.json();
    const requestId = data.id || data.request_id;

    if (!requestId) {
      console.error("[MUAPI_WEBHOOK_ERROR] Missing request id", data);
      return NextResponse.json({ error: "Missing request id" }, { status: 400 });
    }

    const shot = await AIService.processResult(requestId, data);

    if (!shot) {
      console.warn(`[MUAPI_WEBHOOK] No shot for requestId ${requestId}`);
      return NextResponse.json({ error: "Shot not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true, status: shot.status });
  } catch (error) {
    console.error("[MUAPI_WEBHOOK_ERROR]", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
