import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { AIService } from "@/lib/services/ai";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const reels = await AIService.listReels(session.user.id);
    return NextResponse.json(reels);
  } catch (error) {
    console.error("[REELS_LIST]", error);
    return NextResponse.json({ error: "Failed to fetch reels" }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const { sourceImage } = body;

    if (!sourceImage) {
      return NextResponse.json({ error: "An image is required" }, { status: 400 });
    }

    const reel = await AIService.createReel(session.user.id, body);
    return NextResponse.json(reel);
  } catch (error) {
    if (error.message === "Insufficient credits available") {
      return NextResponse.json({ error: "Insufficient credits" }, { status: 403 });
    }
    console.error("[REELS_CREATE]", error);
    return NextResponse.json({ error: error.message || "Internal Error" }, { status: 500 });
  }
}

/** Cost preview — no credits charged. */
export async function PUT(req) {
  try {
    const body = await req.json();
    return NextResponse.json(AIService.quote(body));
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
}

export async function DELETE(req) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  try {
    await AIService.deleteReel(id, session.user.id);
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export { prisma };
