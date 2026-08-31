"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { FiZap, FiLayers, FiDownload, FiGithub } from "react-icons/fi";
import { SiVercel } from "react-icons/si";

import Footer from "@/components/Footer";
import { STYLE_LIST, CAMERA_LIST } from "@/lib/shotPresets";
import { ENGINE_LIST } from "@/lib/config";

const STEPS = [
  {
    icon: "🖼️",
    title: "Drop one image",
    body: "A product shot, a portrait, a frame from a shoot — one still is all PunchCut needs.",
  },
  {
    icon: "⚡",
    title: "Pick a punch style",
    body: "Punchy, Hypercut, Orbit Story… each style is a ready-made shot list of camera moves.",
  },
  {
    icon: "🎬",
    title: "Get a reel of shots",
    body: "Every shot renders in parallel as its own image-to-video clip, in the order you'll cut them.",
  },
];

export default function Landing() {
  return (
    <div className="min-h-dvh flex flex-col bg-bg-page text-primary-text">

      <main className="flex-1 w-full overflow-y-auto scrollbar-subtle">
        {/* Hero */}
        <section className="relative max-w-7xl mx-auto px-4 pt-16 pb-12 sm:px-6 lg:px-8 text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-primary/10 border border-primary/20 rounded-full mb-5">
            <FiZap className="text-primary text-xs" />
            <span className="text-[10px] font-black text-primary uppercase tracking-widest">
              Image → Punchy Video
            </span>
          </div>

          <motion.h1
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-4xl sm:text-6xl font-black tracking-tight leading-[1.05]"
          >
            One image.
            <br />
            <span className="text-primary">A whole reel of shots.</span>
          </motion.h1>

          <p className="mt-5 text-sm sm:text-base text-secondary-text max-w-2xl mx-auto leading-relaxed">
            PunchCut AI takes a single still and turns it into a storyboard of short, hard-cutting video
            shots — each one rendered with a different camera move. Built for Reels, TikTok and Shorts
            creators who want volume, not one-off clips.
          </p>

          <div className="mt-8 flex items-center justify-center gap-3 flex-wrap">
            <Link
              href="/studio"
              className="bg-primary text-white px-7 py-3 rounded-full text-sm font-black uppercase tracking-wide hover:bg-primary-hover transition-all shadow-lg shadow-primary/20"
            >
              Open the studio
            </Link>
            <a
              href="https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FAnil-matcha%2Fawesome-generative-ai-apps"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 border border-divider px-6 py-3 rounded-full text-sm font-bold hover:border-primary transition-colors"
            >
              <SiVercel /> Deploy your own
            </a>
          </div>

          <p className="mt-4 text-[10px] text-secondary-text uppercase tracking-widest">
            MIT licensed · Stripe billing · Google sign-in · MuAPI engines
          </p>
        </section>

        {/* Camera library strip */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-12">
          <div className="rounded-2xl border border-divider bg-bg-card p-5">
            <p className="text-[10px] font-black uppercase tracking-widest text-secondary-text mb-3">
              {CAMERA_LIST.length} camera moves in the library
            </p>
            <div className="flex flex-wrap gap-2">
              {CAMERA_LIST.map((camera) => (
                <span
                  key={camera.id}
                  className="rounded-full border border-divider px-3 py-1.5 text-[11px] font-bold"
                >
                  {camera.emoji} {camera.label}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* Steps */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid gap-4 md:grid-cols-3">
          {STEPS.map((step) => (
            <div key={step.title} className="rounded-2xl border border-divider bg-bg-card p-6">
              <div className="text-3xl mb-3">{step.icon}</div>
              <h3 className="text-sm font-black uppercase tracking-wide mb-2">{step.title}</h3>
              <p className="text-xs text-secondary-text leading-relaxed">{step.body}</p>
            </div>
          ))}
        </section>

        {/* Styles */}
        <section className="max-w-7xl mx-auto px-4 py-16 sm:px-6 lg:px-8">
          <h2 className="text-2xl font-black uppercase tracking-tight text-center mb-8">
            Styles that ship ready-to-cut shot lists
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {STYLE_LIST.map((preset) => (
              <div
                key={preset.id}
                className="rounded-2xl border border-divider bg-bg-card p-5 hover:border-primary transition-colors"
              >
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-black">
                    {preset.emoji} {preset.label}
                  </h3>
                  <span className="text-[10px] font-bold text-primary">
                    {preset.shots.length} × {preset.secondsPerShot}s
                  </span>
                </div>
                <p className="text-xs text-secondary-text mb-3">{preset.tagline}</p>
                <div className="flex flex-wrap gap-1">
                  {preset.shots.map((cam, i) => {
                    const move = CAMERA_LIST.find((c) => c.id === cam);
                    return (
                      <span
                        key={`${cam}-${i}`}
                        className="rounded bg-bg-elevated border border-divider px-2 py-0.5 text-[10px]"
                      >
                        {move?.label || cam}
                      </span>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Engines */}
        <section className="max-w-7xl mx-auto px-4 pb-16 sm:px-6 lg:px-8 grid gap-4 md:grid-cols-3">
          {ENGINE_LIST.map((engine) => (
            <div key={engine.id} className="rounded-2xl border border-divider bg-bg-card p-5">
              <h3 className="text-sm font-black mb-1 flex items-center gap-2">
                <FiLayers /> {engine.label}
              </h3>
              <p className="text-xs text-secondary-text">{engine.blurb}</p>
            </div>
          ))}
        </section>

        {/* CTA */}
        <section className="max-w-7xl mx-auto px-4 pb-20 sm:px-6 lg:px-8">
          <div className="rounded-2xl border border-primary/30 bg-primary/5 p-8 text-center space-y-4">
            <h2 className="text-2xl font-black">Brand it. Sell it. Keep 100%.</h2>
            <p className="text-xs text-secondary-text max-w-xl mx-auto">
              This is a complete product, not a demo — auth, credits, Stripe billing and a private gallery are
              all wired up. Fork it, put your logo on it, and charge monthly.
            </p>
            <div className="flex items-center justify-center gap-3 flex-wrap">
              <Link
                href="/studio"
                className="bg-primary text-white px-6 py-2.5 rounded-full text-sm font-black hover:bg-primary-hover transition-all"
              >
                Start cutting
              </Link>
              <a
                href="https://github.com/Anil-matcha/awesome-generative-ai-apps"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 border border-divider px-6 py-2.5 rounded-full text-sm font-bold hover:border-primary transition-colors"
              >
                <FiGithub /> Source
              </a>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
