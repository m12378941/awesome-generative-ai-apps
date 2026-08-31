"use client";

import { useSession } from "next-auth/react";
import { useState } from "react";
import Footer from "@/components/Footer";
import { FaCheck, FaInfoCircle } from "react-icons/fa";
import toast, { Toaster } from "react-hot-toast";

const PLANS = [
  {
    id: "starter",
    name: "Starter Pack",
    price: "$9",
    credits: 600,
    description: "About 15 punchy shots on Veo Fast, or 60 on Lite.",
  },
  {
    id: "creator",
    name: "Creator Pack",
    price: "$24",
    credits: 2000,
    description: "Roughly 50 shots — a month of daily Reels.",
    popular: true,
  },
  {
    id: "studio",
    name: "Studio Pack",
    price: "$50",
    credits: 6000,
    description: "For agencies cutting for multiple clients.",
  },
  {
    id: "agency",
    name: "Agency Pack",
    price: "$120",
    credits: 20000,
    description: "Bulk volume at the lowest cost per shot.",
  },
];

export default function Pricing() {
  const { data: session, status } = useSession();
  const [loadingPlan, setLoadingPlan] = useState(null);

  const handleCheckout = async (planId) => {
    if (status !== "authenticated") {
      toast.error("Sign in first to buy credit packs.");
      return;
    }

    setLoadingPlan(planId);
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId }),
      });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error || "Checkout failed");
      if (data.url) window.location.href = data.url;
    } catch (error) {
      toast.error(error.message);
    } finally {
      setLoadingPlan(null);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-bg-page text-primary-text">
      <Toaster position="top-right" />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-12 sm:px-6 lg:px-8 flex flex-col gap-10 items-center">
        <div className="text-center space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-primary/10 border border-primary/20 rounded-full mb-1">
            <FaInfoCircle className="text-primary text-xs" />
            <span className="text-[10px] font-black text-primary uppercase tracking-widest">
              Pricing Plans
            </span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-black tracking-tight uppercase">Buy Credits Packs</h1>
          <p className="text-xs sm:text-sm text-secondary-text max-w-lg leading-relaxed">
            Credits are spent per shot, so a 3-shot punchy reel costs 3× the per-shot rate. Buy once, use on
            any engine.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 w-full">
          {PLANS.map((plan) => (
            <div
              key={plan.id}
              className={`relative rounded-2xl border bg-bg-card p-6 flex flex-col ${
                plan.popular ? "border-primary shadow-lg shadow-primary/10" : "border-divider"
              }`}
            >
              {plan.popular && (
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-primary px-3 py-1 text-[9px] font-black uppercase tracking-widest text-white">
                  Most popular
                </span>
              )}

              <h3 className="text-sm font-black uppercase tracking-wide">{plan.name}</h3>
              <div className="mt-3 flex items-baseline gap-1">
                <span className="text-3xl font-black">{plan.price}</span>
                <span className="text-[10px] text-secondary-text">one-time</span>
              </div>
              <p className="mt-2 text-xs text-secondary-text leading-relaxed flex-1">{plan.description}</p>

              <ul className="mt-4 space-y-1.5 text-[11px]">
                <li className="flex items-center gap-2">
                  <FaCheck className="text-emerald-500 text-[10px]" /> {plan.credits.toLocaleString()} credits
                </li>
                <li className="flex items-center gap-2">
                  <FaCheck className="text-emerald-500 text-[10px]" /> Any engine, any style
                </li>
                <li className="flex items-center gap-2">
                  <FaCheck className="text-emerald-500 text-[10px]" /> Commercial rights on outputs
                </li>
              </ul>

              <button
                onClick={() => handleCheckout(plan.id)}
                disabled={loadingPlan === plan.id}
                className={`mt-5 w-full rounded-full py-2.5 text-xs font-black uppercase tracking-wide transition-all disabled:opacity-60 ${
                  plan.popular
                    ? "bg-primary text-white hover:bg-primary-hover"
                    : "border border-divider hover:border-primary"
                }`}
              >
                {loadingPlan === plan.id ? "Redirecting…" : "Buy pack"}
              </button>
            </div>
          ))}
        </div>

        <p className="text-[10px] text-secondary-text max-w-xl text-center leading-relaxed">
          Payments are handled by Stripe. Credits are added to your account automatically after checkout.
        </p>
      </main>

      <Footer />
    </div>
  );
}
