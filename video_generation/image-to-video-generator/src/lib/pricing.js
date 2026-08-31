/**
 * Credit cost of a SINGLE shot. A "punchy" reel of 3 shots costs 3x this.
 * Numbers mirror the MuAPI per-call pricing used across this repo's templates.
 */
const COST_TABLE = {
  veo31: {
    lite: { "480p": 60, "720p": 60, "1080p": 80 },
    fast: { "480p": 120, "720p": 120, "1080p": 160 },
    quality: { "480p": 500, "720p": 500, "1080p": 650 },
  },
  seedance: {
    "480p": { "480p": 60, "720p": 60, "1080p": 60 },
    "720p": { "480p": 120, "720p": 120, "1080p": 120 },
  },
  wan27: {
    default: { "480p": 60, "720p": 100, "1080p": 140 },
  },
};

export function getShotCreditCost(engine, model, resolution = "720p") {
  const byModel = COST_TABLE[engine] || COST_TABLE.veo31;
  const byRes = byModel[model] || Object.values(byModel)[0];
  return byRes[resolution] ?? byRes["720p"] ?? 60;
}

export function getReelCreditCost({ engine, model, resolution, shotCount }) {
  return getShotCreditCost(engine, model, resolution) * Math.max(1, shotCount || 1);
}
