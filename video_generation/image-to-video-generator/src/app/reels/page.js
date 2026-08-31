"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import toast, { Toaster } from "react-hot-toast";
import { FiLoader, FiTrash2, FiDownload, FiFilm } from "react-icons/fi";

import Footer from "@/components/Footer";
import ReelPlayer from "@/components/ReelPlayer";
import { CAMERA_MOVES } from "@/lib/shotPresets";
import { downloadMedia } from "@/lib/utils";

export default function ReelsGallery() {
  const { status } = useSession();
  const [reels, setReels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/reels");
      if (!res.ok) return;
      const data = await res.json();
      setReels(data);
      setSelected((current) =>
        current ? data.find((r) => r.id === current.id) || null : null
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (status === "authenticated") load();
  }, [status, load]);

  // Keep rendering reels fresh.
  useEffect(() => {
    const hasPending = reels.some((r) => r.status === "processing");
    if (!hasPending) return;
    const timer = setInterval(load, 10000);
    return () => clearInterval(timer);
  }, [reels, load]);

  const remove = async (id) => {
    if (!confirm("Delete this reel?")) return;
    const res = await fetch(`/api/reels?id=${id}`, { method: "DELETE" });
    if (res.ok) {
      setSelected(null);
      load();
      toast.success("Reel deleted");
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
        <Toaster />
        <main className="flex-1 flex items-center justify-center px-6">
          <div className="max-w-md w-full bg-bg-card border border-divider rounded-2xl p-8 text-center space-y-4">
            <div className="text-4xl">🎞️</div>
            <h1 className="text-xl font-black text-primary-text">Your reels live here</h1>
            <Link
              href="/login?next=/reels"
              className="inline-block bg-primary text-white px-6 py-2.5 rounded-full text-sm font-bold"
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

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between mb-6 gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl font-black uppercase tracking-tight">My Reels</h1>
            <p className="text-xs text-secondary-text mt-1">
              Every image you punched into shots, newest first.
            </p>
          </div>
          <Link
            href="/studio"
            className="bg-primary text-white px-5 py-2 rounded-full text-xs font-black uppercase tracking-wide hover:bg-primary-hover transition-all"
          >
            New reel
          </Link>
        </div>

        {loading ? (
          <div className="flex justify-center py-20">
            <FiLoader className="animate-spin text-primary text-2xl" />
          </div>
        ) : reels.length === 0 ? (
          <div className="border border-dashed border-divider rounded-2xl py-20 text-center space-y-2">
            <FiFilm className="mx-auto text-3xl text-secondary-text" />
            <p className="text-sm font-bold">No reels yet</p>
            <Link href="/studio" className="text-xs text-primary hover:underline">
              Cut your first one →
            </Link>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {reels.map((reel) => {
              const done = reel.shots.filter((s) => s.status === "completed").length;
              return (
                <button
                  key={reel.id}
                  onClick={() => setSelected(reel)}
                  className="text-left bg-bg-card border border-divider rounded-2xl overflow-hidden hover:border-primary transition-colors group"
                >
                  <div className="relative aspect-video bg-black">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={reel.sourceImage} alt="" className="w-full h-full object-cover opacity-70" />
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span className="rounded-full bg-black/60 px-3 py-1 text-[10px] font-black text-white uppercase tracking-widest">
                        {reel.shots.length} shots
                      </span>
                    </div>
                    <span
                      className={`absolute top-2 right-2 rounded-full px-2 py-0.5 text-[9px] font-black uppercase ${
                        reel.status === "completed"
                          ? "bg-emerald-500/80 text-black"
                          : reel.status === "failed"
                          ? "bg-red-500/80 text-white"
                          : "bg-primary/80 text-white"
                      }`}
                    >
                      {reel.status === "processing" ? `${done}/${reel.shots.length}` : reel.status}
                    </span>
                  </div>
                  <div className="p-3 space-y-1">
                    <p className="text-xs font-bold line-clamp-1">
                      {reel.prompt || "Untitled reel"}
                    </p>
                    <p className="text-[10px] text-secondary-text uppercase tracking-widest">
                      {reel.engine} · {reel.model} · {reel.aspectRatio} ·{" "}
                      {new Date(reel.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </main>

      {selected && (
        <div
          className="fixed inset-0 z-[300] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSelected(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-bg-card border border-divider rounded-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto scrollbar-subtle p-5 grid gap-5 md:grid-cols-[300px_1fr]"
          >
            <ReelPlayer reel={selected} className="aspect-[9/16]" />

            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-black">{selected.prompt || "Untitled reel"}</h2>
                  <p className="text-[10px] uppercase tracking-widest text-secondary-text mt-1">
                    {selected.engine} · {selected.model} · {selected.aspectRatio} ·{" "}
                    {selected.resolution} · {selected.creditCost} credits
                  </p>
                </div>
                <button
                  onClick={() => remove(selected.id)}
                  className="text-secondary-text hover:text-red-500 transition-colors"
                  title="Delete reel"
                >
                  <FiTrash2 />
                </button>
              </div>

              <div className="space-y-2">
                {selected.shots.map((shot, i) => (
                  <div
                    key={shot.id}
                    className="flex items-center gap-3 border border-divider rounded-lg p-2"
                  >
                    <span className="text-[10px] font-black text-primary w-5">#{i + 1}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold">
                        {CAMERA_MOVES[shot.camera]?.label || shot.camera}
                      </p>
                      <p
                        className={`text-[10px] ${
                          shot.status === "failed" ? "text-red-500" : "text-secondary-text"
                        }`}
                      >
                        {shot.status}
                        {shot.error ? ` — ${shot.error.slice(0, 60)}` : ""}
                      </p>
                    </div>
                    {shot.status === "completed" && (
                      <button
                        onClick={() =>
                          downloadMedia(shot.videoUrl, `punchcut-shot-${i + 1}.mp4`)
                        }
                        className="text-secondary-text hover:text-primary transition-colors"
                      >
                        <FiDownload size={14} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <Footer />
    </div>
  );
}
