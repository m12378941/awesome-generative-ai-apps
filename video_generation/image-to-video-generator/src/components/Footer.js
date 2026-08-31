"use client";

import config from "@/lib/config";

export default function Footer() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="w-full border-t border-divider/40 bg-bg-page py-6 text-center text-xs text-secondary-text mt-auto">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div>
          &copy; {currentYear} {config?.appName || "PunchCut AI"}. MIT licensed — brand it and sell it.
        </div>
        <div className="flex gap-4">
          <a
            href="https://github.com/Anil-matcha/awesome-generative-ai-apps"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-primary-text transition-colors"
          >
            Awesome Generative AI Apps
          </a>
          <span className="opacity-30">•</span>
          <a
            href="https://muapi.ai"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-primary-text transition-colors"
          >
            Powered by MuAPI
          </a>
        </div>
      </div>
    </footer>
  );
}
