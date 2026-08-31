import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { AIService } from "@/lib/services/ai";

/** Re-submit a single failed shot. */
export async function POST(req, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { shotId } = await params;

  try {
    const reel = await AIService.retryShot(session.user.id, shotId);
    return NextResponse.json(reel);
  } catch (error) {
    if (error.message === "Insufficient credits available") {
      return NextResponse.json({ error: "Insufficient credits" }, { status: 403 });
    }
    console.error("[SHOT_RETRY]", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
