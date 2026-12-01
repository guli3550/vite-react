import React, { useEffect, useMemo, useState } from "react";
import type { SocialPromoItem, SocialPromoRowSetting } from "../../types/socialPromo";
import { SocialPromoButton } from "./SocialPromoButton";
import {
  buildDisplayList,
  marqueeAnimationName,
  marqueeAnimationValue,
  minCardsForWidth,
  resolveRowSetting,
} from "../../lib/socialPromoMotion";
import "./socialPromoPerf.css";

interface SocialPromoMarqueeRowProps {
  rowNumber: 1 | 2 | 3;
  items: SocialPromoItem[];
  setting?: SocialPromoRowSetting;
  isDark?: boolean;
  /** External pause (e.g. the expandable panel is closed). */
  paused?: boolean;
  variant?: "pill" | "highlight";
}

function readViewportWidth(): number {
  if (typeof window === "undefined") return 390;
  return window.innerWidth || 390;
}

function useViewportWidth(): number {
  const [width, setWidth] = useState<number>(readViewportWidth);
  useEffect(() => {
    let timer = 0;
    const onResize = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setWidth(readViewportWidth()), 150);
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", onResize);
    };
  }, []);
  return width;
}

/**
 * True only while the row is actually on screen and the tab/app is visible.
 * Off-screen or backgrounded marquees must not keep animating.
 */
function useIsActive(el: HTMLElement | null): boolean {
  const [inView, setInView] = useState<boolean>(true);
  const [pageVisible, setPageVisible] = useState<boolean>(
    () => typeof document === "undefined" || !document.hidden
  );

  useEffect(() => {
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const last = entries[entries.length - 1];
        if (last) setInView(last.isIntersecting);
      },
      { threshold: 0 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [el]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const onVisibility = () => setPageVisible(!document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  return inView && pageVisible;
}

/**
 * One shared, passive scroll listener for all marquee rows. While the page (or
 * any scroll container) is being scrolled, <html data-guli-scrolling="1"> is set
 * and socialPromoPerf.css pauses the marquee tracks, so the compositor only has
 * to scroll the page. The attribute is cleared 180 ms after the last scroll event.
 */
let scrollPauseUsers = 0;
let scrollPauseTimer = 0;

function onAnyScroll(): void {
  const root = document.documentElement;
  if (root.dataset.guliScrolling !== "1") root.dataset.guliScrolling = "1";
  window.clearTimeout(scrollPauseTimer);
  scrollPauseTimer = window.setTimeout(() => {
    delete root.dataset.guliScrolling;
  }, 180);
}

function useScrollPause(): void {
  useEffect(() => {
    if (typeof document === "undefined" || typeof window === "undefined") return;
    scrollPauseUsers += 1;
    if (scrollPauseUsers === 1) {
      document.addEventListener("scroll", onAnyScroll, { capture: true, passive: true });
    }
    return () => {
      scrollPauseUsers -= 1;
      if (scrollPauseUsers === 0) {
        document.removeEventListener("scroll", onAnyScroll, { capture: true });
        window.clearTimeout(scrollPauseTimer);
        delete document.documentElement.dataset.guliScrolling;
      }
    };
  }, []);
}

export const SocialPromoMarqueeRow: React.FC<SocialPromoMarqueeRowProps> = ({
  rowNumber,
  items,
  setting,
  isDark = false,
  paused = false,
  variant = "pill",
}) => {
  const [isPaused, setIsPaused] = useState(false);
  const [containerEl, setContainerEl] = useState<HTMLDivElement | null>(null);
  const isActive = useIsActive(containerEl);
  const viewportWidth = useViewportWidth();
  useScrollPause();

  // Admin value (seconds) -> safe 5-180 range; DB value always beats the code default.
  const resolved = resolveRowSetting(setting, rowNumber);

  // Repeat cards until one group is at least as wide as the screen (no empty tail on desktop).
  const displayList = useMemo(
    () => buildDisplayList(items ?? [], minCardsForWidth(viewportWidth)),
    [items, viewportWidth]
  );

  if (!items?.length || !resolved.isEnabled) return null;

  const isRunning = !paused && !isPaused && isActive;
  const itemGap = variant === "highlight" ? "14px" : "12px";

  const renderCards = (suffix: string) =>
    displayList.map((item, idx) => (
      <SocialPromoButton
        key={`r${rowNumber}-${suffix}-${item.id}-${idx}`}
        item={item}
        isDark={isDark}
        variant={variant}
      />
    ));

  // Hover pause is for real mice only: touch emulates mouseenter and would leave the row paused.
  const onPointerEnter = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse") setIsPaused(true);
  };
  const onPointerLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse") setIsPaused(false);
  };
  // Keyboard focus pauses; a tap-focus (touch) does not.
  const onFocusCapture = (e: React.FocusEvent<HTMLDivElement>) => {
    try {
      if (e.target.matches(":focus-visible")) setIsPaused(true);
    } catch {
      // :focus-visible unsupported -> never pause on focus
    }
  };
  const onBlurCapture = () => setIsPaused(false);

  return (
    <div
      ref={setContainerEl}
      className="guli-social-marquee-container"
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onFocusCapture={onFocusCapture}
      onBlurCapture={onBlurCapture}
      style={{
        width: "100%",
        overflow: "hidden",
        position: "relative",
        padding: variant === "highlight" ? "2px 0" : "4px 0",
        touchAction: "pan-y",
        // No mask-image here: masking a container whose child animates forces a
        // full re-composite on every frame on low-end Android WebViews.
        contain: "layout paint",
      }}
    >
      <style>{`
        @keyframes ${marqueeAnimationName(rowNumber, "left")} {
          from { transform: translate3d(0, 0, 0); }
          to { transform: translate3d(-50%, 0, 0); }
        }
        @keyframes ${marqueeAnimationName(rowNumber, "right")} {
          from { transform: translate3d(-50%, 0, 0); }
          to { transform: translate3d(0, 0, 0); }
        }
        .guli-social-promo-pill:hover,
        .guli-social-promo-highlight:hover { transform: translateY(-2px) scale(1.03); }
        .guli-social-promo-pill:active,
        .guli-social-promo-highlight:active { transform: scale(0.95); }

        @media (prefers-reduced-motion: reduce) {
          .guli-social-marquee-track-${rowNumber} {
            animation-duration: ${resolved.durationSeconds}s !important;
            animation-iteration-count: infinite !important;
          }
        }
      `}</style>

      <div
        className={`guli-social-marquee-track guli-social-marquee-track-${rowNumber}`}
        data-duration-seconds={resolved.durationSeconds}
        data-direction={resolved.direction}
        style={{
          display: "flex",
          flexWrap: "nowrap",
          gap: 0,
          width: "max-content",
          minWidth: "max-content",
          animation: marqueeAnimationValue(rowNumber, resolved.direction, resolved.durationSeconds),
          animationPlayState: isRunning ? "running" : "paused",
        }}
      >
        <div
          className="guli-social-marquee-group"
          style={{ display: "flex", flex: "0 0 auto", gap: itemGap, paddingRight: itemGap }}
        >
          {renderCards("a")}
        </div>
        <div
          className="guli-social-marquee-group"
          aria-hidden="true"
          style={{ display: "flex", flex: "0 0 auto", gap: itemGap, paddingRight: itemGap }}
        >
          {renderCards("b")}
        </div>
      </div>
    </div>
  );
};
