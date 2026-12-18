import { memo, useEffect, useRef } from "react";
import {
  SNOW_QUALITY_PROFILES,
  SNOW_SUPPRESS_SELECTOR,
  computeQualityFlakeCount,
  computeSnowMasterOpacity,
  computeSnowPixelRatio,
  createSnowflake,
  isSnowInteractionBusy,
  nextSnowQualityTier,
  pickInitialSnowQuality,
  resolveSnowPalette,
  shouldResizeSnowCanvas,
  stepSnowflake,
  type SnowPalette,
  type SnowQualityTier,
  type SnowTheme,
  type Snowflake,
} from "../utils/snowSimulation";
import "./SnowfallOverlay.css";

interface SnowfallOverlayProps {
  active: boolean;
  forceLightTheme?: boolean;
}

interface SpriteSet {
  glow: HTMLCanvasElement;
  crystal: HTMLCanvasElement;
}

/** Extra "busy" time after mount: the app is booting and the main thread is crowded. */
const BOOT_BUSY_MS = 2500;
/** Governor stays silent while the app boots, so start-up jank never downgrades the snow. */
const GOVERNOR_GRACE_MS = 4000;
/** Frames measured per governor window. */
const GOVERNOR_WINDOW_FRAMES = 60;
/** How often the (cheap) "is a full-screen page open?" check runs. */
const SUPPRESS_CHECK_MS = 500;
/** While a full-screen page hides the snow, wake up only this often. */
const SUPPRESSED_POLL_MS = 400;

function getDocumentTheme(forceLight = false): SnowTheme {
  if (forceLight || typeof document === "undefined") return "light";
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}

function buildSnowSprites(palette: SnowPalette): SpriteSet {
  // 1. Pre-baked crisp frost/bokeh orb (40x40) with bright core & icy halo
  const glow = document.createElement("canvas");
  glow.width = 40;
  glow.height = 40;
  const gCtx = glow.getContext("2d");
  if (gCtx) {
    const grad = gCtx.createRadialGradient(20, 20, 0, 20, 20, 19);
    grad.addColorStop(0, palette.coreColor);
    grad.addColorStop(0.42, palette.coreColor);
    grad.addColorStop(0.72, palette.midColor);
    grad.addColorStop(1, palette.outerColor);
    gCtx.fillStyle = grad;
    gCtx.fillRect(0, 0, 40, 40);
  }

  // 2. Pre-baked 6-point crystalline star flake with crisp halo & rim (52x52)
  const crystal = document.createElement("canvas");
  crystal.width = 52;
  crystal.height = 52;
  const cCtx = crystal.getContext("2d");
  if (cCtx) {
    const halo = cCtx.createRadialGradient(26, 26, 2, 26, 26, 24);
    halo.addColorStop(0, palette.midColor);
    halo.addColorStop(1, palette.outerColor);
    cCtx.fillStyle = halo;
    cCtx.fillRect(0, 0, 52, 52);

    const drawBranches = (strokeStyle: string, lineWidth: number) => {
      cCtx.save();
      cCtx.translate(26, 26);
      cCtx.strokeStyle = strokeStyle;
      cCtx.lineWidth = lineWidth;
      cCtx.lineCap = "round";
      cCtx.lineJoin = "round";

      for (let arm = 0; arm < 6; arm++) {
        cCtx.save();
        cCtx.rotate((arm * Math.PI) / 3);
        cCtx.beginPath();
        cCtx.moveTo(0, 0);
        cCtx.lineTo(0, -17.5);

        // Delicate crystalline barbs near outer tip
        cCtx.moveTo(0, -10.5);
        cCtx.lineTo(-4.2, -14.2);
        cCtx.moveTo(0, -10.5);
        cCtx.lineTo(4.2, -14.2);

        cCtx.stroke();
        cCtx.restore();
      }
      cCtx.restore();
    };

    // Crisp rim first so light-mode white crystals pop cleanly over white/pink cards
    drawBranches(palette.crystalRim, 3.6);
    drawBranches(palette.crystalStroke, 1.7);
  }

  return { glow, crystal };
}

type NavigatorHints = Navigator & {
  deviceMemory?: number;
  connection?: { saveData?: boolean };
};

function SnowfallOverlayImpl({ active, forceLightTheme = false }: SnowfallOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const activeRef = useRef(active);
  const forceLightRef = useRef(forceLightTheme);
  const masterOpacityRef = useRef(0);
  const flakesRef = useRef<Snowflake[]>([]);
  const spritesRef = useRef<SpriteSet | null>(null);
  const sizeRef = useRef({ width: 0, height: 0, dpr: 1 });
  const tierRef = useRef<SnowQualityTier>("normal");
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const lastDrawRef = useRef(0);
  const timeSecRef = useRef(0);
  const lastInteractionRef = useRef(0);
  const reducedMotionRef = useRef(false);
  const startLoopRef = useRef<(() => void) | null>(null);

  // Theme sprites (rebuilt only when the forced-light splash state changes).
  // Declared first so sprites exist before the render loop starts.
  useEffect(() => {
    forceLightRef.current = forceLightTheme;
    if (typeof document === "undefined") return;
    spritesRef.current = buildSnowSprites(resolveSnowPalette(getDocumentTheme(forceLightTheme)));
  }, [forceLightTheme]);

  // One-time setup: canvas size, quality tier, listeners and the render loop.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const hints = navigator as NavigatorHints;
    const motionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    reducedMotionRef.current = Boolean(motionQuery?.matches);

    tierRef.current = pickInitialSnowQuality({
      hardwareConcurrency: hints.hardwareConcurrency,
      deviceMemory: hints.deviceMemory,
      saveData: hints.connection?.saveData,
      reducedMotion: reducedMotionRef.current,
    });

    ctxRef.current = canvas.getContext("2d", { alpha: true });

    const mountedAt = performance.now();
    // Treat the boot window as "busy" so the snow runs lighter while the app starts.
    lastInteractionRef.current = mountedAt + BOOT_BUSY_MS;
    const governorStartsAt = mountedAt + GOVERNOR_GRACE_MS;

    const syncFlakeCount = () => {
      const { width, height } = sizeRef.current;
      const target = computeQualityFlakeCount(width, height, tierRef.current);
      const flakes = flakesRef.current;
      if (flakes.length < target) {
        for (let i = flakes.length; i < target; i++) {
          flakes.push(createSnowflake(width, height, false));
        }
      } else if (flakes.length > target) {
        flakes.length = target;
      }
    };

    const applyCanvasSize = (force: boolean) => {
      const width = document.documentElement.clientWidth || window.innerWidth || 390;
      const height = window.innerHeight || 844;
      const dpr = computeSnowPixelRatio(window.devicePixelRatio || 1, tierRef.current);
      const prev = sizeRef.current;
      if (!force && prev.dpr === dpr && !shouldResizeSnowCanvas(prev, { width, height })) {
        return;
      }
      sizeRef.current = { width, height, dpr };
      // Assigning width/height reallocates the backing store, so only do it when needed.
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      syncFlakeCount();
    };

    applyCanvasSize(true);

    // Resize is debounced: mobile browsers fire many viewport resizes while scrolling.
    let resizeTimer: number | null = null;
    const onResize = () => {
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        resizeTimer = null;
        applyCanvasSize(false);
      }, 200);
    };

    // Scrolling / touching marks the app busy so snow drops to a lighter frame rate.
    const markInteraction = () => {
      lastInteractionRef.current = performance.now();
    };

    const themeObserver = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.attributeName === "data-theme") {
          spritesRef.current = buildSnowSprites(
            resolveSnowPalette(getDocumentTheme(forceLightRef.current))
          );
          break;
        }
      }
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    const onMotionChange = (event: MediaQueryListEvent) => {
      reducedMotionRef.current = event.matches;
    };

    window.addEventListener("resize", onResize);
    window.visualViewport?.addEventListener("resize", onResize);
    window.addEventListener("scroll", markInteraction, { capture: true, passive: true });
    window.addEventListener("touchmove", markInteraction, { passive: true });
    window.addEventListener("wheel", markInteraction, { passive: true });
    motionQuery?.addEventListener?.("change", onMotionChange);

    // Frame-cost governor state
    const perf = { workEma: 0, gapEma: 0, workSamples: 0, gapSamples: 0, frames: 0, badStreak: 0 };
    let suppressed = false;
    let lastSuppressCheck = 0;
    let clearedWhileSuppressed = false;

    const clearCanvas = (ctx: CanvasRenderingContext2D) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };

    const frame = (now: number) => {
      rafRef.current = null;
      const ctx = ctxRef.current;
      const sprites = spritesRef.current;
      if (!ctx || !sprites) return;

      // A full-screen page (Reels, chat, settings, modal) hides the canvas: do not draw for nobody.
      if (now - lastSuppressCheck >= SUPPRESS_CHECK_MS) {
        lastSuppressCheck = now;
        suppressed = document.querySelector(SNOW_SUPPRESS_SELECTOR) !== null;
      }
      if (suppressed) {
        if (!clearedWhileSuppressed) {
          clearCanvas(ctx);
          clearedWhileSuppressed = true;
        }
        lastDrawRef.current = now;
        // Nothing to show once faded out: end the loop; it restarts when snow becomes active.
        if (!activeRef.current && masterOpacityRef.current <= 0) return;
        lastSuppressCheck = 0; // re-check on the very next wake-up
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          if (rafRef.current === null) rafRef.current = window.requestAnimationFrame(frame);
        }, SUPPRESSED_POLL_MS);
        return;
      }
      clearedWhileSuppressed = false;

      // Frame-rate cap: skip vsyncs until the tier's interval has elapsed.
      const profile = SNOW_QUALITY_PROFILES[tierRef.current];
      const busy = isSnowInteractionBusy(now, lastInteractionRef.current);
      const interval = busy ? profile.busyFrameIntervalMs : profile.frameIntervalMs;
      const elapsed = now - lastDrawRef.current;
      if (elapsed < interval - 2) {
        rafRef.current = window.requestAnimationFrame(frame);
        return;
      }
      lastDrawRef.current = now;

      const workStart = performance.now();
      const dt = Math.min(0.12, Math.max(0.001, elapsed / 1000));
      const motionDt = reducedMotionRef.current ? dt * 0.42 : dt;
      timeSecRef.current += motionDt;

      const nextOpacity = computeSnowMasterOpacity(masterOpacityRef.current, activeRef.current, dt);
      masterOpacityRef.current = nextOpacity;

      const { width, height, dpr } = sizeRef.current;
      clearCanvas(ctx);

      if (nextOpacity <= 0 && !activeRef.current) {
        return; // fully faded out: let the loop end until snow is active again
      }

      const flakes = flakesRef.current;
      const timeSec = timeSecRef.current;
      const easedMasterOpacity = nextOpacity * nextOpacity * (3 - 2 * nextOpacity);

      for (let i = 0; i < flakes.length; i++) {
        const flake = flakes[i];

        // Long (degraded) frames are split so flake speed never depends on frame rate.
        let remaining = motionDt;
        while (remaining > 0.0005) {
          const slice = remaining > 0.05 ? 0.05 : remaining;
          stepSnowflake(flake, slice, timeSec, width, height);
          remaining -= slice;
        }

        const drawAlpha = flake.alpha * easedMasterOpacity;
        if (drawAlpha <= 0.01) continue;

        ctx.globalAlpha = drawAlpha;

        // setTransform per flake replaces save()/translate()/rotate()/restore().
        if (flake.kind === "crystal") {
          const size = flake.radius * 3.8;
          const cos = Math.cos(flake.rotation) * dpr;
          const sin = Math.sin(flake.rotation) * dpr;
          ctx.setTransform(cos, sin, -sin, cos, flake.x * dpr, flake.y * dpr);
          ctx.drawImage(sprites.crystal, -size / 2, -size / 2, size, size);
        } else {
          const size = flake.radius * 3.2;
          ctx.setTransform(dpr, 0, 0, dpr, flake.x * dpr, flake.y * dpr);
          ctx.drawImage(sprites.glow, -size / 2, -size / 2, size, size);
        }
      }

      ctx.globalAlpha = 1;
      ctx.setTransform(1, 0, 0, 1, 0, 0);

      // Governor: measure what a frame costs and step down if the device struggles.
      const work = performance.now() - workStart;
      perf.workEma = perf.workSamples === 0 ? work : perf.workEma * 0.9 + work * 0.1;
      perf.workSamples++;
      if (!busy && elapsed < 250) {
        perf.gapEma = perf.gapSamples === 0 ? elapsed : perf.gapEma * 0.9 + elapsed * 0.1;
        perf.gapSamples++;
      }
      perf.frames++;
      if (perf.frames >= GOVERNOR_WINDOW_FRAMES) {
        if (now >= governorStartsAt) {
          const nextTier = nextSnowQualityTier(tierRef.current, {
            avgWorkMs: perf.workEma,
            avgGapMs: perf.gapSamples > 10 ? perf.gapEma : 0,
          });
          perf.badStreak = nextTier !== tierRef.current ? perf.badStreak + 1 : 0;
          if (perf.badStreak >= 2) {
            tierRef.current = nextTier;
            perf.badStreak = 0;
            applyCanvasSize(true);
          }
        }
        perf.frames = 0;
        perf.workSamples = 0;
        perf.gapSamples = 0;
      }

      rafRef.current = window.requestAnimationFrame(frame);
    };

    startLoopRef.current = () => {
      if (rafRef.current !== null || timerRef.current !== null) return;
      lastDrawRef.current = performance.now();
      rafRef.current = window.requestAnimationFrame(frame);
    };

    return () => {
      startLoopRef.current = null;
      themeObserver.disconnect();
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      window.removeEventListener("resize", onResize);
      window.visualViewport?.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", markInteraction, true);
      window.removeEventListener("touchmove", markInteraction);
      window.removeEventListener("wheel", markInteraction);
      motionQuery?.removeEventListener?.("change", onMotionChange);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  // Run the loop ONLY while snow is active or still fading out.
  useEffect(() => {
    activeRef.current = active;
    if (active || masterOpacityRef.current > 0) {
      startLoopRef.current?.();
    }
  }, [active]);

  return (
    <canvas
      ref={canvasRef}
      className="guliSnowCanvas"
      data-over-splash={forceLightTheme ? "true" : undefined}
      aria-hidden="true"
    />
  );
}

// memo: the music panel re-renders on every drag/slider move; snow only needs to react to its two props.
export const SnowfallOverlay = memo(SnowfallOverlayImpl);

export default SnowfallOverlay;
