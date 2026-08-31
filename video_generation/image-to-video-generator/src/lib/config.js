/**
 * Centralized configuration for PunchCut AI (image -> punchy video).
 * All environment variables are validated and exported from here.
 */

const config = {
  appName: "PunchCut AI",
  tagline: "One image. A whole reel of punchy shots.",
  theme: process.env.NEXT_PUBLIC_THEME || "violet",
  auth: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    },
    secret: process.env.NEXTAUTH_SECRET,
    url: process.env.NEXTAUTH_URL || "http://localhost:3000",
    webhookUrl:
      process.env.WEBHOOK_URL || process.env.NEXTAUTH_URL || "http://localhost:3000",
  },
  stripe: {
    publishableKey: process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY,
    secretKey: process.env.STRIPE_SECRET_KEY,
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
    plans: {
      starter: { id: "starter", name: "Starter Pack", credits: 600, price: 900 },
      creator: { id: "creator", name: "Creator Pack", credits: 2000, price: 2400 },
      studio: { id: "studio", name: "Studio Pack", credits: 6000, price: 5000 },
      agency: { id: "agency", name: "Agency Pack", credits: 20000, price: 12000 },
    },
  },
  ai: {
    uploadEndpoint: "https://api.muapi.ai/api/v1/upload_file",
    pollEndpoint: (requestId) =>
      `https://api.muapi.ai/api/v1/predictions/${requestId}/result`,
    engines: {
      veo31: {
        id: "veo31",
        label: "Veo 3.1",
        blurb: "Google's cinematic image-to-video. Best faces + motion coherence.",
        apiKey: process.env.VEO31_API_KEY || process.env.MUAPI_API_KEY,
        models: {
          lite: {
            id: "lite",
            label: "Lite",
            endpoint: "https://api.muapi.ai/api/v1/veo3.1-lite-image-to-video",
          },
          fast: {
            id: "fast",
            label: "Fast",
            endpoint: "https://api.muapi.ai/api/v1/veo3.1-fast-image-to-video",
          },
          quality: {
            id: "quality",
            label: "Quality",
            endpoint: "https://api.muapi.ai/api/v1/veo3.1-image-to-video",
          },
        },
      },
      seedance: {
        id: "seedance",
        label: "Seedance 2.0",
        blurb: "ByteDance engine — punchy motion, great for fast cuts.",
        apiKey: process.env.SEEDANCE_API_KEY || process.env.MUAPI_API_KEY,
        models: {
          "480p": {
            id: "480p",
            label: "480p",
            endpoint: "https://api.muapi.ai/api/v1/seedance-2.0-i2v-480p",
          },
          "720p": {
            id: "720p",
            label: "720p",
            endpoint: "https://api.muapi.ai/api/v1/seedance-v2.0-i2v",
          },
        },
      },
      wan27: {
        id: "wan27",
        label: "Wan 2.7",
        blurb: "Ultra-fast high-motion shots for rapid iteration.",
        apiKey: process.env.WAN27_API_KEY || process.env.MUAPI_API_KEY,
        models: {
          default: {
            id: "default",
            label: "Standard",
            endpoint: "https://api.muapi.ai/api/v1/wan2.7-image-to-video",
          },
        },
      },
    },
  },
  db: {
    url: process.env.DATABASE_URL,
  },
};

export const ENGINE_LIST = Object.values(config.ai.engines).map((engine) => ({
  id: engine.id,
  label: engine.label,
  blurb: engine.blurb,
  models: Object.values(engine.models).map((m) => ({ id: m.id, label: m.label })),
}));

/** Server-side helper: resolve engine + model to an endpoint + key. */
export function resolveEngine(engineId, modelId) {
  const engine = config.ai.engines[engineId] || config.ai.engines.veo31;
  const model = engine.models[modelId] || Object.values(engine.models)[0];
  return { engineId: engine.id, modelId: model.id, endpoint: model.endpoint, apiKey: engine.apiKey };
}

// Simple validation to warn if critical keys are missing
const requiredKeys = [
  ["GOOGLE_CLIENT_ID", config.auth.google.clientId],
  ["GOOGLE_CLIENT_SECRET", config.auth.google.clientSecret],
  ["STRIPE_SECRET_KEY", config.stripe.secretKey],
  ["DATABASE_URL", config.db.url],
];

if (typeof window === "undefined") {
  requiredKeys.forEach(([name, value]) => {
    if (!value) {
      console.warn(`[CONFIG] Warning: Missing critical environment variable: ${name}`);
    }
  });
}

export default config;
