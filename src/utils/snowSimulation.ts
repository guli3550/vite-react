export type SnowTheme = "light" | "dark";
export type SnowDepthLayer = 0 | 1 | 2;
export type SnowSpriteKind = "dot" | "glow" | "crystal";

export interface Snowflake {
  x: number;
  y: number;
  radius: number;
  speedY: number;
  driftX: number;
  swayAmp: number;
  swayFreq: number;
  swayPhase: number;
  alpha: number;
  rotation: number;
  spinSpeed: number;
  depth: SnowDepthLayer;
  kind: SnowSpriteKind;
}

export interface SnowPalette {
  coreColor: string;
  midColor: string;
  outerColor: string;
  crystalStroke: string;
  crystalRim: string;
}

export const SNOW_FADE_IN_RATE = 0.62; // ~1.61s gentle, gradual fade in
export const SNOW_FADE_OUT_RATE = 0.85; // ~1.18s gentle fade out when paused

/**
 * Pages/overlays that fully cover the storefront (Reels, Chat, Settings, modals).
 * The snow canvas is hidden by CSS there, so the render loop must not keep
 * drawing frames nobody can see.
 */
export const SNOW_SUPPRESS_SELECTOR =
  ".reelsPageActive, .chatPageActive, .profileSettingsPage, .gsModalOverlay, .guliProfileModalOverlay";

export function clampSnowDelta(rawDeltaSeconds: number): number {
  if (!Number.isFinite(rawDeltaSeconds) || rawDeltaSeconds <= 0) return 0;
  return Math.min(0.05, rawDeltaSeconds);
}

/**
 * Computes balanced snowflake count from viewport area so mobile screens look
 * lively without clutter (44..54) and wide desktops stay rich (up to 88).
 */
export function computeFlakeCount(width: number, height: number): number {
  const safeW = Number.isFinite(width) && width > 0 ? width : 390;
  const safeH = Number.isFinite(height) && height > 0 ? height : 844;
  const area = safeW * safeH;
  const raw = Math.round(area / 14500);
  return Math.min(88, Math.max(44, raw));
}

/* ------------------------------------------------------------------------
   Performance tiers — keep the snow cheap on the main thread so scrolling,
   taps and page opening never wait for it.
   ------------------------------------------------------------------------ */

export type SnowQualityTier = "normal" | "low" | "minimal";

export interface SnowQualityProfile {
  /** Multiplier applied to computeFlakeCount(). */
  density: number;
  /** Highest canvas pixel ratio used by the overlay. */
  maxDpr: number;
  /** Minimum time between drawn frames while the screen is idle. */
  frameIntervalMs: number;
  /** Minimum time between drawn frames while the user scrolls/touches or the app boots. */
  busyFrameIntervalMs: number;
  /** Lower bound for the flake count of this tier. */
  minFlakes: number;
}

export const SNOW_QUALITY_PROFILES: Record<SnowQualityTier, SnowQualityProfile> = {
  normal: {
    density: 0.8,
    maxDpr: 1.5,
    frameIntervalMs: 1000 / 30,
    busyFrameIntervalMs: 1000 / 20,
    minFlakes: 16,
  },
  low: {
    density: 0.5,
    maxDpr: 1,
    frameIntervalMs: 1000 / 24,
    busyFrameIntervalMs: 1000 / 15,
    minFlakes: 12,
  },
  minimal: {
    density: 0.3,
    maxDpr: 1,
    frameIntervalMs: 1000 / 20,
    busyFrameIntervalMs: 1000 / 12,
    minFlakes: 8,
  },
};

/** Picks the starting tier from cheap device hints (budget phones start lighter). */
export function pickInitialSnowQuality(env: {
  hardwareConcurrency?: number | null;
  deviceMemory?: number | null;
  saveData?: boolean | null;
  reducedMotion?: boolean | null;
}): SnowQualityTier {
  if (env.saveData || env.reducedMotion) return "low";
  const memory = Number(env.deviceMemory);
  if (Number.isFinite(memory) && memory > 0 && memory <= 3) return "low";
  const cores = Number(env.hardwareConcurrency);
  if (Number.isFinite(cores) && cores > 0 && cores <= 4) return "low";
  return "normal";
}

/** Flake count for a quality tier (never below the tier's own minimum). */
export function computeQualityFlakeCount(
  width: number,
  height: number,
  tier: SnowQualityTier
): number {
  const profile = SNOW_QUALITY_PROFILES[tier] ?? SNOW_QUALITY_PROFILES.normal;
  return Math.max(profile.minFlakes, Math.round(computeFlakeCount(width, height) * profile.density));
}

/** Canvas pixel ratio, capped per tier (soft snow does not need native 3x density). */
export function computeSnowPixelRatio(devicePixelRatio: number, tier: SnowQualityTier): number {
  const profile = SNOW_QUALITY_PROFILES[tier] ?? SNOW_QUALITY_PROFILES.normal;
  const safe = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return Math.min(profile.maxDpr, Math.max(1, safe));
}

/**
 * Reallocating a canvas backing store is expensive and clears it. Mobile
 * browsers fire tiny viewport height changes while the address bar collapses,
 * so only real width changes or large height changes justify a resize.
 */
export function shouldResizeSnowCanvas(
  prev: { width: number; height: number },
  next: { width: number; height: number },
  minHeightDelta = 80
): boolean {
  if (!(prev.width > 0) || !(prev.height > 0)) return true;
  if (Math.abs(next.width - prev.width) >= 1) return true;
  return Math.abs(next.height - prev.height) >= minHeightDelta;
}

/** True while the user is scrolling/touching (or the app is still booting). */
export function isSnowInteractionBusy(
  nowMs: number,
  lastInteractionMs: number,
  holdMs = 220
): boolean {
  if (!Number.isFinite(nowMs) || !Number.isFinite(lastInteractionMs)) return false;
  return nowMs - lastInteractionMs < holdMs;
}

/**
 * Runtime governor: steps one tier down when frames keep costing too much
 * main-thread time or keep arriving late. It never steps back up, which
 * avoids flip-flopping on a struggling device.
 */
export function nextSnowQualityTier(
  current: SnowQualityTier,
  metrics: { avgWorkMs: number; avgGapMs: number }
): SnowQualityTier {
  if (current === "minimal") return current;
  const profile = SNOW_QUALITY_PROFILES[current] ?? SNOW_QUALITY_PROFILES.normal;
  const work = Number.isFinite(metrics.avgWorkMs) ? metrics.avgWorkMs : 0;
  const gap = Number.isFinite(metrics.avgGapMs) ? metrics.avgGapMs : 0;
  const slowWork = work > 4;
  const slowFrames = gap > profile.frameIntervalMs * 1.7;
  if (!slowWork && !slowFrames) return current;
  return current === "normal" ? "low" : "minimal";
}

/**
 * Smoothly steps master canvas opacity between 0 and 1 so snowfall starts gently
 * and dissolves naturally when music pauses or hides.
 */
export function computeSnowMasterOpacity(
  currentOpacity: number,
  active: boolean,
  dt: number
): number {
  const safeCurrent = Number.isFinite(currentOpacity)
    ? Math.min(1, Math.max(0, currentOpacity))
    : 0;
  const safeDt = clampSnowDelta(dt);
  if (safeDt === 0) return safeCurrent;

  const next = active
    ? safeCurrent + SNOW_FADE_IN_RATE * safeDt
    : safeCurrent - SNOW_FADE_OUT_RATE * safeDt;
  return Math.min(1, Math.max(0, Math.round(next * 1000) / 1000));
}

export function shouldSnowfallRender(params: {
  splashFinished: boolean;
  isAudiblyActive: boolean;
  userEnabled: boolean;
  volume: number;
  pauseReasonCount: number;
  pageHidden: boolean;
}): boolean {
  if (params.pageHidden || params.pauseReasonCount > 0) return false;
  if (!params.userEnabled || clampSnowDelta(params.volume) <= 0) return false;
  if (!params.splashFinished) return true;
  return params.isAudiblyActive;
}

export function resolveSnowPalette(theme: SnowTheme): SnowPalette {
  if (theme === "dark") {
    return {
      coreColor: "rgba(255, 255, 255, 0.98)",
      midColor: "rgba(196, 232, 255, 0.56)",
      outerColor: "rgba(186, 230, 253, 0)",
      crystalStroke: "rgba(255, 255, 255, 0.96)",
      crystalRim: "rgba(165, 218, 255, 0.48)",
    };
  }
  // Light storefront canvas (#fff9fa / #ffffff): luminous snow-white core framed by crisp icy azure halo
  return {
    coreColor: "rgba(255, 255, 255, 0.98)",
    midColor: "rgba(86, 142, 206, 0.62)",
    outerColor: "rgba(126, 178, 232, 0)",
    crystalStroke: "rgba(255, 255, 255, 0.98)",
    crystalRim: "rgba(74, 132, 198, 0.78)",
  };
}

/**
 * Low-frequency natural winter breeze (px/sec) using layered non-harmonic sines.
 */
export function computeWindVelocity(timeSec: number): number {
  if (!Number.isFinite(timeSec)) return 0;
  return Math.sin(timeSec * 0.24) * 14 + Math.sin(timeSec * 0.59 + 1.4) * 6;
}

export function createSnowflake(
  width: number,
  height: number,
  spawnAtTop = false,
  rng: () => number = Math.random
): Snowflake {
  const safeW = width > 0 ? width : 390;
  const safeH = height > 0 ? height : 844;
  const layerRoll = rng();

  // 3 depth strata: 40% far mist, 38% mid flakes, 22% foreground hero flakes
  const depth: SnowDepthLayer = layerRoll < 0.4 ? 0 : layerRoll < 0.78 ? 1 : 2;

  let radius: number;
  let speedY: number;
  let swayAmp: number;
  let swayFreq: number;
  let alpha: number;
  let kind: SnowSpriteKind;
  let spinSpeed = 0;

  if (depth === 0) {
    radius = 2.1 + rng() * 1.1;
    speedY = 26 + rng() * 16;
    swayAmp = 7 + rng() * 8;
    swayFreq = 0.7 + rng() * 0.6;
    alpha = 0.56 + rng() * 0.2;
    kind = "dot";
  } else if (depth === 1) {
    radius = 3.4 + rng() * 1.6;
    speedY = 44 + rng() * 24;
    swayAmp = 13 + rng() * 12;
    swayFreq = 0.9 + rng() * 0.7;
    alpha = 0.74 + rng() * 0.2;
    kind = rng() < 0.25 ? "crystal" : "glow";
    if (kind === "crystal") {
      spinSpeed = (rng() < 0.5 ? -1 : 1) * (0.25 + rng() * 0.4);
    }
  } else {
    radius = 5.2 + rng() * 2.4;
    speedY = 66 + rng() * 28;
    swayAmp = 18 + rng() * 16;
    swayFreq = 1.05 + rng() * 0.65;
    alpha = 0.86 + rng() * 0.14;
    kind = rng() < 0.68 ? "crystal" : "glow";
    spinSpeed = (rng() < 0.5 ? -1 : 1) * (0.35 + rng() * 0.55);
  }

  return {
    x: rng() * safeW,
    y: spawnAtTop ? -radius * 3 - rng() * 36 : rng() * safeH,
    radius,
    speedY,
    driftX: (rng() - 0.5) * 8,
    swayAmp,
    swayFreq,
    swayPhase: rng() * Math.PI * 2,
    alpha,
    rotation: rng() * Math.PI * 2,
    spinSpeed,
    depth,
    kind,
  };
}

export function stepSnowflake(
  flake: Snowflake,
  dt: number,
  timeSec: number,
  width: number,
  height: number,
  rng: () => number = Math.random
): void {
  const safeDt = clampSnowDelta(dt);
  if (safeDt === 0) return;

  const depthWindScale = flake.depth === 0 ? 0.45 : flake.depth === 1 ? 0.8 : 1.15;
  const wind = computeWindVelocity(timeSec) * depthWindScale;
  const swayVelX =
    Math.cos(timeSec * flake.swayFreq + flake.swayPhase) * flake.swayAmp;

  flake.x += (wind + flake.driftX + swayVelX) * safeDt;
  flake.y += flake.speedY * safeDt;
  if (flake.spinSpeed !== 0) {
    flake.rotation += flake.spinSpeed * safeDt;
  }

  const margin = flake.radius * 3 + 8;

  // Seamless horizontal wrapping
  if (flake.x > width + margin) {
    flake.x = -margin;
  } else if (flake.x < -margin) {
    flake.x = width + margin;
  }

  // Respawn smoothly above the top edge when passing bottom
  if (flake.y > height + margin) {
    const fresh = createSnowflake(width, height, true, rng);
    flake.x = fresh.x;
    flake.y = fresh.y;
    flake.swayPhase = fresh.swayPhase;
    flake.rotation = fresh.rotation;
  }
}
