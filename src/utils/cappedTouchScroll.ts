/**
 * Keeps native finger tracking but replaces the browser's unbounded touch fling
 * with a short, capped inertial glide. Shared by browser, Telegram WebView and
 * Capacitor Android because all three render the same storefront.
 */
export const MAX_TOUCH_FLING_PX_PER_MS = 1.05;
export const TOUCH_FLING_DECAY_PER_FRAME = 0.92;
export const TOUCH_FLING_FRAME_MS = 16;

export function clampTouchVelocity(velocity: number): number {
  if (!Number.isFinite(velocity)) return 0;
  return Math.max(
    -MAX_TOUCH_FLING_PX_PER_MS,
    Math.min(MAX_TOUCH_FLING_PX_PER_MS, velocity),
  );
}

export function decayTouchVelocity(velocity: number, frames = 1): number {
  if (!Number.isFinite(velocity) || !Number.isFinite(frames) || frames <= 0) {
    return Number.isFinite(velocity) ? velocity : 0;
  }
  return velocity * Math.pow(TOUCH_FLING_DECAY_PER_FRAME, frames);
}

type ScrollTarget = HTMLElement;

const EXCLUDED_SELECTOR = [
  "input",
  "textarea",
  "select",
  "button",
  "a",
  "[contenteditable='true']",
  ".productGallerySwipe",
  ".reelsContainer",
].join(",");

function isScrollableY(element: HTMLElement): boolean {
  const style = window.getComputedStyle(element);
  return /(auto|scroll|overlay)/.test(style.overflowY) &&
    element.scrollHeight > element.clientHeight + 1;
}

function resolvePageScrollTarget(target: EventTarget | null): ScrollTarget | null {
  if (!(target instanceof Element)) return null;
  if (target.closest(EXCLUDED_SELECTOR)) return null;

  const appShell = document.querySelector<HTMLElement>(".appShell");
  let current: Element | null = target;
  while (current && current !== appShell && current !== document.body && current !== document.documentElement) {
    if (current instanceof HTMLElement && isScrollableY(current)) {
      // Leave nested sheets, chat panes and other independent scrollers native.
      return null;
    }
    current = current.parentElement;
  }

  if (appShell && isScrollableY(appShell)) return appShell;
  const scrollingElement = document.scrollingElement;
  return scrollingElement instanceof HTMLElement ? scrollingElement : null;
}

export function installCappedTouchScroll(): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") return () => {};

  let target: ScrollTarget | null = null;
  let lastY = 0;
  let lastTime = 0;
  let velocity = 0;
  let tracking = false;
  let verticalGesture = false;
  let animationFrame = 0;
  let lastFrameTime = 0;

  const stopFling = () => {
    if (animationFrame) window.cancelAnimationFrame(animationFrame);
    animationFrame = 0;
    velocity = 0;
    lastFrameTime = 0;
  };

  const onTouchStart = (event: TouchEvent) => {
    if (event.touches.length !== 1) {
      tracking = false;
      target = null;
      stopFling();
      return;
    }

    target = resolvePageScrollTarget(event.target);
    tracking = Boolean(target);
    verticalGesture = false;
    lastY = event.touches[0].clientY;
    lastTime = event.timeStamp || performance.now();
    stopFling();
  };

  const onTouchMove = (event: TouchEvent) => {
    if (!tracking || !target || event.touches.length !== 1) return;
    const touch = event.touches[0];
    const now = event.timeStamp || performance.now();
    const deltaY = touch.clientY - lastY;
    const deltaX = Math.abs(touch.clientX - (event as any).__guliStartX || 0);

    if (!verticalGesture) {
      const startX = (onTouchStart as any).__guliStartX as number | undefined;
      if (startX !== undefined && Math.abs(touch.clientX - startX) > Math.abs(deltaY) * 1.15) {
        tracking = false;
        target = null;
        return;
      }
      if (Math.abs(deltaY) < 2) return;
      verticalGesture = true;
    }

    if (event.cancelable) event.preventDefault();
    const elapsed = Math.max(1, now - lastTime);
    velocity = clampTouchVelocity(-deltaY / elapsed);
    target.scrollTop -= deltaY;
    lastY = touch.clientY;
    lastTime = now;
  };

  const onTouchEnd = () => {
    if (!tracking || !verticalGesture || !target) {
      tracking = false;
      target = null;
      return;
    }

    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    tracking = false;
    if (reducedMotion || Math.abs(velocity) < 0.08) {
      target = null;
      return;
    }

    lastFrameTime = performance.now();
    const animate = (now: number) => {
      if (!target || document.visibilityState === "hidden") {
        stopFling();
        target = null;
        return;
      }
      const elapsed = Math.min(32, Math.max(1, now - lastFrameTime));
      lastFrameTime = now;
      target.scrollTop += velocity * elapsed;
      velocity = decayTouchVelocity(velocity, elapsed / TOUCH_FLING_FRAME_MS);
      if (Math.abs(velocity) < 0.035) {
        stopFling();
        target = null;
        return;
      }
      animationFrame = window.requestAnimationFrame(animate);
    };
    animationFrame = window.requestAnimationFrame(animate);
  };

  const onTouchCancel = () => {
    tracking = false;
    target = null;
    stopFling();
  };

  // Record the initial X coordinate without interfering with horizontal galleries.
  const startWithCoordinates = (event: TouchEvent) => {
    (onTouchStart as any).__guliStartX = event.touches[0]?.clientX ?? 0;
    onTouchStart(event);
  };

  document.addEventListener("touchstart", startWithCoordinates, { capture: true, passive: true });
  document.addEventListener("touchmove", onTouchMove, { capture: true, passive: false });
  document.addEventListener("touchend", onTouchEnd, { capture: true, passive: true });
  document.addEventListener("touchcancel", onTouchCancel, { capture: true, passive: true });

  return () => {
    document.removeEventListener("touchstart", startWithCoordinates, true);
    document.removeEventListener("touchmove", onTouchMove, true);
    document.removeEventListener("touchend", onTouchEnd, true);
    document.removeEventListener("touchcancel", onTouchCancel, true);
    tracking = false;
    target = null;
    stopFling();
  };
}
