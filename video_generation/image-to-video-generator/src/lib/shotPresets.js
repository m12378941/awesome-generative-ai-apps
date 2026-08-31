/**
 * Camera moves + style recipes.
 * Shared by the studio UI (so the user can preview the shot list) and the
 * AI service (so the same list is what actually gets submitted to MuAPI).
 */

export const CAMERA_MOVES = {
  "punch-in": {
    id: "punch-in",
    label: "Punch In",
    emoji: "🎯",
    motion:
      "a fast punch-in zoom that slams toward the subject with slight edge motion blur",
  },
  "whip-left": {
    id: "whip-left",
    label: "Whip Left",
    emoji: "↩️",
    motion:
      "a whip pan to the left with streaking motion blur that settles back on the subject",
  },
  "orbit-right": {
    id: "orbit-right",
    label: "Orbit Right",
    emoji: "🌀",
    motion: "a quick orbital arc travelling around the subject from left to right",
  },
  "macro-snap": {
    id: "macro-snap",
    label: "Macro Snap",
    emoji: "🔍",
    motion:
      "a snap zoom into an extreme close-up detail with shallow depth of field",
  },
  "crash-out": {
    id: "crash-out",
    label: "Crash Out",
    emoji: "💥",
    motion: "a rapid pull-back that crashes out and reveals the entire scene",
  },
  "tilt-up": {
    id: "tilt-up",
    label: "Tilt Up",
    emoji: "⬆️",
    motion: "a dynamic tilt-up that reveals the subject from the ground upward",
  },
  "low-dolly": {
    id: "low-dolly",
    label: "Low Dolly",
    emoji: "🎬",
    motion: "a low-angle dolly pushing forward at knee height",
  },
  handheld: {
    id: "handheld",
    label: "Handheld",
    emoji: "🤳",
    motion: "an energetic handheld push-in with natural organic camera shake",
  },
  "static-breathe": {
    id: "static-breathe",
    label: "Static Breathe",
    emoji: "🌫️",
    motion:
      "an almost locked-off shot with a slow breathing push and living atmosphere",
  },
  "rise-reveal": {
    id: "rise-reveal",
    label: "Rise Reveal",
    emoji: "🚁",
    motion: "a rising crane move lifting up and above the subject",
  },
};

export const STYLE_PRESETS = {
  punchy: {
    id: "punchy",
    label: "Punchy",
    tagline: "Hard cuts, back-to-back punches",
    emoji: "⚡",
    pacing: "hard-cut",
    secondsPerShot: 4,
    shots: ["punch-in", "whip-left", "orbit-right"],
  },
  hypercut: {
    id: "hypercut",
    label: "Hypercut",
    tagline: "Five punches in a row",
    emoji: "🔥",
    pacing: "rapid-fire",
    secondsPerShot: 4,
    shots: ["punch-in", "whip-left", "macro-snap", "orbit-right", "crash-out"],
  },
  orbitStory: {
    id: "orbitStory",
    label: "Orbit Story",
    tagline: "Four angles around the subject",
    emoji: "🌀",
    pacing: "flowing",
    secondsPerShot: 6,
    shots: ["punch-in", "orbit-right", "tilt-up", "crash-out"],
  },
  handheld: {
    id: "handheld",
    label: "Handheld Energy",
    tagline: "Gritty, in-the-moment",
    emoji: "🤳",
    pacing: "raw",
    secondsPerShot: 4,
    shots: ["handheld", "whip-left", "macro-snap"],
  },
  cinematic: {
    id: "cinematic",
    label: "Cinematic",
    tagline: "Slow, filmic, wide",
    emoji: "🎞️",
    pacing: "slow-burn",
    secondsPerShot: 8,
    shots: ["rise-reveal", "low-dolly"],
  },
  smooth: {
    id: "smooth",
    label: "Smooth One-Take",
    tagline: "A single gliding shot",
    emoji: "🌊",
    pacing: "gliding",
    secondsPerShot: 8,
    shots: ["static-breathe"],
  },
};

export const STYLE_LIST = Object.values(STYLE_PRESETS);
export const CAMERA_LIST = Object.values(CAMERA_MOVES);

export function getStyle(styleId) {
  return STYLE_PRESETS[styleId] || STYLE_PRESETS.punchy;
}

export function getCamera(cameraId) {
  return CAMERA_MOVES[cameraId] || CAMERA_MOVES["punch-in"];
}

/**
 * Build the final prompt sent to the image-to-video model for one shot.
 * The user's idea + the camera move + consistency guards so every shot
 * still looks like the same subject and scene.
 */
export function buildShotPrompt({ prompt, camera, pacing, secondsPerShot }) {
  const move = getCamera(camera);
  const idea = (prompt || "").trim();
  const subject = idea || "the subject in the reference image";

  return [
    idea ? `${idea}.` : `Bring ${subject} to life.`,
    `Camera move: ${move.motion}.`,
    `One continuous ${secondsPerShot}-second take, ${pacing} pacing, no internal cuts.`,
    "Keep the subject identity, wardrobe, colours and lighting consistent with the reference image.",
    "Cinematic grade, no text overlays, no watermark, no subtitles.",
  ]
    .filter(Boolean)
    .join(" ");
}

/** Shot list the studio previews and the API submits. */
export function buildShotPlan({ style, shotCount, cameraOverride = [] }) {
  const preset = getStyle(style);
  let plan = [...preset.shots];

  if (cameraOverride?.length) {
    plan = cameraOverride;
  } else if (shotCount && shotCount > 0) {
    if (shotCount <= plan.length) {
      plan = plan.slice(0, shotCount);
    } else {
      // Extend by cycling through every camera move we have.
      const extras = CAMERA_LIST.map((c) => c.id).filter((id) => !plan.includes(id));
      while (plan.length < shotCount && extras.length) {
        plan.push(extras.shift());
      }
    }
  }

  return plan.filter((id) => CAMERA_MOVES[id]);
}
