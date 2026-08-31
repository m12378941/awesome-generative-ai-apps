import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { AIService } from "@/lib/services/ai";

export async function GET(req, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  try {
    const reel = await AIService.getReel(id, session.user.id);
    if (!reel) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(reel);
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
