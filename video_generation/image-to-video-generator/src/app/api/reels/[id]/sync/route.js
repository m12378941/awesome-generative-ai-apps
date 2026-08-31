import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { AIService } from "@/lib/services/ai";

/**
 * Poll MuAPI for every pending shot. Used when the app runs without a public
 * webhook URL (local dev) — the studio calls this while a reel is rendering.
 */
export async function POST(req, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  try {
    const reel = await AIService.syncReel(id, session.user.id);
    if (!reel) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(reel);
  } catch (error) {
    console.error("[REEL_SYNC]", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
