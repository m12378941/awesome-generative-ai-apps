<div align="center">

# ⚡ PunchCut AI

**Turn one image into a whole reel of punchy, hard-cutting video shots.**

<p>
  <img src="https://img.shields.io/badge/⚡Next.js-16-ff6b6b?style=for-the-badge&logo=next.js&logoColor=white&labelColor=1a1a2e">
  <img src="https://img.shields.io/badge/🐘Prisma-PostgreSQL-4ecdc4?style=for-the-badge&logo=prisma&logoColor=white&labelColor=1a1a2e">
  <img src="https://img.shields.io/badge/💳Stripe-Billing-635bff?style=for-the-badge&logo=stripe&logoColor=white&labelColor=1a1a2e">
  <img src="https://img.shields.io/badge/License-MIT-8B5CF6?style=for-the-badge&logo=opensourceinitiative&logoColor=white&labelColor=1a1a2e">
</p>

<p>
  <a href="https://github.com/Anil-matcha/awesome-generative-ai-apps"><img src="https://img.shields.io/badge/Part%20of-Awesome%20Generative%20AI%20Apps-FFD700?style=for-the-badge&logo=github&logoColor=black" alt="Awesome Generative AI Apps"></a>
  <img src="https://img.shields.io/badge/MuAPI-Powered-7c3aed?style=for-the-badge&logoColor=white&labelColor=1a1a2e">
</p>

</div>

---

## The idea

Every image-to-video tool gives you **one** clip from **one** image. Real short-form content is a
_sequence_ — punch in, whip left, orbit, snap to a detail, crash back out.

PunchCut AI takes a single still and fires it off as a **storyboard of shots**, each one a separate
image-to-video render with its own camera move. Shots render in parallel, land in your gallery in
order, and play back to back in the studio so you can feel the cut before you export.

**One image in → a ready-to-cut shot list out.**

### Why it sells

| | Example: PunchCut AI |
|---|---|
| **You charge** | $24 for 2,000 credits (~16 three-shot reels) |
| **AI cost per reel** | ~$1.20 (3 × Veo 3.1 Fast calls via MuAPI) |
| **Your margin** | ~95% |

Short-form creators pay monthly tools money for volume, not for single clips. Credits are spent
**per shot**, so one upload reliably burns several credits — the best possible shape for a
credit-based product.

---

## Features

- **One image → N shots.** Every shot is its own image-to-video job with a different camera move.
- **6 style recipes.** Punchy, Hypercut, Orbit Story, Handheld Energy, Cinematic, Smooth One-Take.
- **10 camera moves.** Punch In, Whip Left, Orbit Right, Macro Snap, Crash Out, Tilt Up, Low Dolly,
  Handheld, Static Breathe, Rise Reveal — click any shot chip in the studio to swap its move.
- **3 engines.** Veo 3.1 (lite / fast / quality), Seedance 2.0 (480p / 720p), Wan 2.7.
- **Vertical-first.** 9:16 default for Reels / TikTok / Shorts, plus 16:9, 1:1, 4:3, 3:4.
- **Live storyboard.** Shots stream in as they finish; failed shots show the API error and can be
  retried individually (credits are refunded automatically on failure).
- **Punch preview.** Plays the finished shots back to back — the exact order you'd cut them in.
- **Full SaaS plumbing.** Google sign-in, credit wallet, Stripe checkout + webhook, private gallery.

---

## How a reel is generated

```
Upload image ──► pick style ──► PunchCut builds a shot list
                                   │
                                   ├─ shot 1: prompt + "fast punch-in zoom"      ──► MuAPI i2v
                                   ├─ shot 2: prompt + "whip pan to the left"    ──► MuAPI i2v
                                   └─ shot 3: prompt + "orbital arc around…"     ──► MuAPI i2v
                                                                                       │
                             webhook (or poller) ──► Shot rows updated ──► Reel status
```

Every shot prompt is assembled in `src/lib/shotPresets.js` from:

1. your idea,
2. the camera move for that shot,
3. consistency guards ("keep the subject identity, wardrobe and lighting consistent with the
   reference image", "no internal cuts", "no text overlays").

That consistency block is what makes 3–5 separately-rendered clips still cut together as one reel.

---

## Stack

Next.js 16 (App Router) · React 19 · Tailwind CSS 4 · Prisma 7 + PostgreSQL · NextAuth (Google) ·
Stripe · Framer Motion · MuAPI

---

## Quick start

```bash
# 1. Install
npm install

# 2. Configure
cp .env.example .env.local   # then fill in the values below

# 3. Create the tables
npx prisma db push

# 4. Run
npm run dev
```

### Environment variables

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | ✅ | Any Postgres (Neon, Supabase, Railway, local) |
| `NEXTAUTH_SECRET` | ✅ | `openssl rand -base64 32` |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | ✅ | Google OAuth sign-in |
| `MUAPI_API_KEY` | ✅ | One key powers all three engines |
| `STRIPE_SECRET_KEY` / `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` / `STRIPE_WEBHOOK_SECRET` | ✅ | Credit packs |
| `WEBHOOK_URL` | ➖ | Public URL MuAPI calls when a shot finishes. **Leave empty in local dev** — the studio polls instead |
| `NEXT_PUBLIC_THEME` | ➖ | `violet` (default), `emerald`, `rose`, `amber`, `indigo`, `cyberpunk`, `sunset`, `midnight` |
| `DEV_LOGIN` / `DEV_START_CREDITS` | ➖ | `DEV_LOGIN=true` adds a one-click demo sign-in. **Never enable in production** |

Per-engine key overrides (`VEO31_API_KEY`, `SEEDANCE_API_KEY`, `WAN27_API_KEY`) are optional — they
all fall back to `MUAPI_API_KEY`.

### Webhooks vs polling

- **Production:** set `WEBHOOK_URL` to your deployed URL. MuAPI POSTs to
  `/api/webhook/muapi`, that route marks the shot complete and rolls the reel status up.
- **Local dev:** leave `WEBHOOK_URL` empty. The studio calls `/api/reels/[id]/sync` every 6 seconds,
  which polls `https://api.muapi.ai/api/v1/predictions/{requestId}/result` until every shot lands.

Same `AIService.processResult()` handles both paths, so behaviour is identical.

---

## Project layout

```
prisma/schema.prisma        User · Reel · Shot (+ NextAuth models)
src/lib/shotPresets.js      Camera moves, style recipes, prompt builder   ← the product
src/lib/pricing.js          Per-shot credit costs
src/lib/config.js           Engines, endpoints, Stripe plans
src/lib/services/ai.js      Reel creation, submission, polling, webhook, retry
src/app/studio/             The workspace: upload → plan → generate → storyboard
src/app/reels/              Private gallery of past reels
src/app/api/reels/          CRUD, sync (poll), per-shot retry
src/app/api/webhook/muapi/  Shot completion webhook
```

---

## Credit costs

Charged **per shot**, refunded automatically if a render fails:

| Engine | 480p | 720p | 1080p |
|---|---|---|---|
| Veo 3.1 Lite | 60 | 60 | 80 |
| Veo 3.1 Fast | 120 | 120 | 160 |
| Veo 3.1 Quality | 500 | 500 | 650 |
| Seedance 480p / 720p | 60 / 120 | | |
| Wan 2.7 | 60 | 100 | 140 |

A 3-shot punchy reel on Veo Fast 720p = **360 credits**. Adjust the numbers in
`src/lib/pricing.js` to set your own margin.

---

## Monetisation

- Sell credit packs (edit plans in `src/lib/config.js` → `stripe.plans` and `src/app/pricing/page.js`).
- Or swap to subscriptions — `BillingService` is the only place that talks to Stripe.
- New users start with 25 credits; bump the default in `prisma/schema.prisma`.

MIT licensed — brand it, charge for it, keep 100%.

---

## Deploy

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FAnil-matcha%2Fawesome-generative-ai-apps)

1. Deploy, then set the env vars above (use your Vercel URL as `WEBHOOK_URL`).
2. `npx prisma db push` against your production database.
3. Point the Stripe webhook at `https://your-domain/api/webhook/stripe`.

---

## Related projects

> 🎨 **[Explore 50+ more open-source AI apps →](https://github.com/Anil-matcha/awesome-generative-ai-apps)**

- [Veo Video Generator](https://github.com/SamurAIGPT/veo4-video-generator) — single-clip text/image-to-video
- [Seedance 2 Generator](https://github.com/SamurAIGPT/seedance-2-generator) — text-to-video playground
- [AI Clipping Generator](https://github.com/SamurAIGPT/ai-clipping-generator) — long video → viral shorts
