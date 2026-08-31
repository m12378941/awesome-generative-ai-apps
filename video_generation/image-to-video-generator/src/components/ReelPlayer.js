"use client";

import { useEffect, useRef, useState } from "react";
import { FiPlay, FiPause, FiDownload } from "react-icons/fi";
import { downloadMedia } from "@/lib/utils";

/**
 * Plays a reel's shots back to back — the "punchy cut" without rendering:
 * the cuts you see are exactly the cuts you get when you drop the clips
 * into CapCut / Premiere in the same order.
 */
export default function ReelPlayer({ reel, className = "" }) {
  const readyShots = (reel.shots || []).filter((s) => s.status === "completed" && s.videoUrl);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const videoRef = useRef(null);

  const current = readyShots[index];

  useEffect(() => {
    setIndex(0);
  }, [reel.id]);

  useEffect(() => {
    if (!playing) return;
    const video = videoRef.current;
    if (!video) return;

    const onEnded = () => {
      setIndex((i) => (i + 1 < readyShots.length ? i + 1 : 0));
    };

    video.addEventListener("ended", onEnded);
    video.play().catch(() => setPlaying(false));
    return () => video.removeEventListener("ended", onEnded);
  }, [playing, index, readyShots.length]);

  if (readyShots.length === 0) {
    return (
      <div className={`flex items-center justify-center bg-bg-card border border-divider rounded-xl text-xs text-secondary-text ${className}`}>
        No finished shots yet
      </div>
    );
  }

  return (
    <div className={`relative bg-black rounded-xl overflow-hidden border border-divider ${className}`}>
      <video
        ref={videoRef}
        key={current?.id}
        src={current?.videoUrl}
        className="w-full h-full object-contain"
        playsInline
        muted
        poster={reel.sourceImage}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        controls={false}
      />

      <div className="absolute bottom-3 left-3 right-3 flex items-center gap-2">
        <button
          onClick={() => {
            const video = videoRef.current;
            if (!video) return;
            if (playing) video.pause();
            else video.play();
          }}
          className="h-8 w-8 rounded-full bg-white/90 text-black flex items-center justify-center hover:bg-white transition-colors"
        >
          {playing ? <FiPause size={14} /> : <FiPlay size={14} />}
        </button>

        <div className="flex-1 flex gap-1">
          {readyShots.map((shot, i) => (
            <button
              key={shot.id}
              onClick={() => setIndex(i)}
              className={`flex-1 h-1.5 rounded-full transition-colors ${
                i === index ? "bg-primary" : "bg-white/30 hover:bg-white/60"
              }`}
              title={`Shot ${i + 1}`}
            />
          ))}
        </div>

        <span className="text-[10px] font-bold text-white/80 tabular-nums">
          {index + 1}/{readyShots.length}
        </span>
      </div>

      <div className="absolute top-3 right-3 flex gap-2">
        <button
          onClick={() => downloadMedia(current.videoUrl, `punchcut-${reel.id}-shot-${index + 1}.mp4`)}
          className="h-8 px-3 rounded-full bg-black/60 text-white text-[10px] font-bold flex items-center gap-1.5 hover:bg-black/80 transition-colors"
        >
          <FiDownload size={12} />
          Shot {index + 1}
        </button>
      </div>
    </div>
  );
}
