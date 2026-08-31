"use client";

import { signIn, useSession } from "next-auth/react";
import { useEffect, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { FaGoogle, FaInfoCircle } from "react-icons/fa";
import { FiUserCheck } from "react-icons/fi";

function LoginContent() {
  const { status } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get("next") || searchParams.get("callbackUrl") || "/studio";
  const [providers, setProviders] = useState({});

  useEffect(() => {
    if (status === "authenticated") router.push(next);
  }, [status, router, next]);

  // The dev-login provider only exists when DEV_LOGIN=true, so ask NextAuth.
  useEffect(() => {
    fetch("/api/auth/providers")
      .then((res) => res.json())
      .then((data) => setProviders(data || {}))
      .catch(() => setProviders({}));
  }, []);

  return (
    <div className="min-h-dvh flex items-center justify-center bg-bg-page px-6 text-primary-text">
      <div className="relative bg-bg-card border border-divider w-full max-w-md rounded-lg p-8 space-y-8 shadow-2xl">
        <div className="flex flex-col items-center text-center space-y-4">
          <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center text-2xl text-primary font-black">
            ⚡
          </div>
          <h2 className="text-2xl font-black uppercase tracking-tight">Sign in to PunchCut</h2>
          <p className="text-xs font-semibold text-secondary-text leading-relaxed px-4">
            Sign in to generate reels, keep a private gallery of every shot, and top up credits.
          </p>
        </div>

        <div className="space-y-3">
          <button
            onClick={() => signIn("google", { callbackUrl: next })}
            className="w-full py-3.5 bg-white text-neutral-900 rounded-full text-xs font-bold flex items-center justify-center gap-3 hover:opacity-90 transition-all active:scale-[0.98]"
          >
            <FaGoogle className="text-sm text-red-500" />
            <span>Continue with Google</span>
          </button>

          {providers["dev-login"] && (
            <button
              onClick={() => signIn("dev-login", { callbackUrl: next })}
              className="w-full py-3 border border-dashed border-divider rounded-full text-xs font-bold flex items-center justify-center gap-2 text-secondary-text hover:border-primary hover:text-primary transition-all"
            >
              <FiUserCheck /> Continue as demo user (dev only)
            </button>
          )}
        </div>

        <div className="flex items-start gap-2.5 bg-primary/5 border border-primary/10 p-3.5 rounded text-[11px] leading-relaxed text-secondary-text">
          <FaInfoCircle className="text-primary text-xs shrink-0 mt-0.5" />
          <span>
            By signing in you agree to the terms of this deployment. Purchases are Stripe-secured and credits
            are added automatically.
          </span>
        </div>
      </div>
    </div>
  );
}

export default function Login() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh flex items-center justify-center bg-bg-page text-primary-text">
          <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
