import { useEffect, useRef } from "react";
import {
  computeFlakeCount,
  computeSnowMasterOpacity,
  createSnowflake,
  resolveSnowPalette,
  stepSnowflake,
  type SnowPalette,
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

export function SnowfallOverlay({ active, forceLightTheme = false }: SnowfallOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeRef = useRef(active);
  const forceLightRef = useRef(forceLightTheme);
  const masterOpacityRef = useRef(0);
  const flakesRef = useRef<Snowflake[]>([]);
  const spritesRef = useRef<SpriteSet | null>(null);
  const sizeRef = useRef({ width: 390, height: 844, dpr: 1 });
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number>(0);
  const timeSecRef = useRef<number>(0);
  const reducedMotionRef = useRef(false);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    forceLightRef.current = forceLightTheme;
    if (typeof document !== "undefined") {
      spritesRef.current = buildSnowSprites(resolveSnowPalette(getDocumentTheme(forceLightTheme)));
    }
  }, [forceLightTheme]);

  // Setup canvas dimensions, theme sprite cache, and reduced-motion detection
  useEffect(() => {
    if (typeof window === "undefined") return;

    const motionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    reducedMotionRef.current = Boolean(motionQuery?.matches);

    const refreshSprites = () => {
      spritesRef.current = buildSnowSprites(
        resolveSnowPalette(getDocumentTheme(forceLightRef.current))
      );
    };
    refreshSprites();

    const syncCanvasSize = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const width = document.documentElement.clientWidth || window.innerWidth || 390;
      const height = window.innerHeight || 844;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      sizeRef.current = { width, height, dpr };
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);

      const targetCount = computeFlakeCount(width, height);
      const current = flakesRef.current;
      if (current.length < targetCount) {
        for (let i = current.length; i < targetCount; i++) {
          current.push(createSnowflake(width, height, false));
        }
      } else if (current.length > targetCount) {
        current.length = targetCount;
      }
    };

    syncCanvasSize();

    const themeObserver = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.attributeName === "data-theme") {
          refreshSprites();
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

    window.addEventListener("resize", syncCanvasSize);
    window.visualViewport?.addEventListener("resize", syncCanvasSize);
    motionQuery?.addEventListener?.("change", onMotionChange);

    return () => {
      themeObserver.disconnect();
      window.removeEventListener("resize", syncCanvasSize);
      window.visualViewport?.removeEventListener("resize", syncCanvasSize);
      motionQuery?.removeEventListener?.("change", onMotionChange);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  // Drive smooth rAF loop ONLY while active or gently fading out
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!active && masterOpacityRef.current <= 0) return;

    if (flakesRef.current.length === 0) {
      const { width, height } = sizeRef.current;
      const count = computeFlakeCount(width, height);
      for (let i = 0; i < count; i++) {
        flakesRef.current.push(createSnowflake(width, height, false));
      }
    }

    if (rafRef.current !== null) return;
    lastTsRef.current = performance.now();

    const renderFrame = (now: number) => {
      const canvas = canvasRef.current;
      const sprites = spritesRef.current;
      if (!canvas || !sprites) {
        rafRef.current = null;
        return;
      }

      const rawDt = (now - lastTsRef.current) / 1000;
      lastTsRef.current = now;
      const baseDt = Math.min(0.05, Math.max(0.001, rawDt));
      const motionDt = reducedMotionRef.current ? baseDt * 0.42 : baseDt;
      timeSecRef.current += motionDt;

      const nextOpacity = computeSnowMasterOpacity(
        masterOpacityRef.current,
        activeRef.current,
        baseDt
      );
      masterOpacityRef.current = nextOpacity;

      const ctx = canvas.getContext("2d");
      if (!ctx) {
        rafRef.current = null;
        return;
      }

      const { width, height, dpr } = sizeRef.current;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      if (nextOpacity <= 0 && !activeRef.current) {
        rafRef.current = null;
        return;
      }

      const flakes = flakesRef.current;
      const timeSec = timeSecRef.current;
      const easedMasterOpacity =
        nextOpacity * nextOpacity * (3 - 2 * nextOpacity);

      for (let i = 0; i < flakes.length; i++) {
        const flake = flakes[i];
        stepSnowflake(flake, motionDt, timeSec, width, height);

        const drawAlpha = flake.alpha * easedMasterOpacity;
        if (drawAlpha <= 0.01) continue;

        ctx.globalAlpha = drawAlpha;

        if (flake.kind === "crystal") {
          const size = flake.radius * 3.8;
          ctx.save();
          ctx.translate(flake.x, flake.y);
          ctx.rotate(flake.rotation);
          ctx.drawImage(sprites.crystal, -size / 2, -size / 2, size, size);
          ctx.restore();
        } else {
          const size = flake.radius * 3.2;
          ctx.drawImage(
            sprites.glow,
            flake.x - size / 2,
            flake.y - size / 2,
            size,
            size
          );
        }
      }

      ctx.globalAlpha = 1;
      rafRef.current = window.requestAnimationFrame(renderFrame);
    };

    rafRef.current = window.requestAnimationFrame(renderFrame);
  }, [active]);

  return (
    <canvas
      ref={canvasRef}
      className="guliSnowCanvas"
      aria-hidden="true"
    />
  );
}

export default SnowfallOverlay;
