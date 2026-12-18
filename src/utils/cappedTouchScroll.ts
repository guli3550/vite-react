/**
 * Keeps native finger tracking but replaces the browser's unbounded touch fling
 * with a short, capped inertial glide. Shared by browser, Telegram WebView and
 * Capacitor Android because all three render the same storefront.
 */
export const MAX_TOUCH_FLING_PX_PER_MS = 1.45;
export const TOUCH_FLING_DECAY_PER_FRAME = 0.95;
export const TOUCH_FLING_FRAME_MS = 16;
export const TOUCH_FLING_STOP_PX_PER_MS = 0.025;

/** Release velocity is measured over the last ~100 ms of finger movement. */
export const VELOCITY_WINDOW_MS = 100;
/** A finger that rested this long before lifting must not start a fling. */
export const VELOCITY_STALE_MS = 80;
/** Total finger travel needed before the gesture direction is decided. */
const DIRECTION_SLOP_PX = 4;
const MAX_SAMPLES = 8;
const MIN_SAMPLE_SPAN_MS = 8;
/** If scrollTop differs from what we last set by more than this, someone else scrolled. */
const EXTERNAL_SCROLL_TOLERANCE_PX = 2;

export interface TouchSample {
  y: number;
  t: number;
}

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

/**
 * Exact distance travelled while the velocity decays over `frames` nominal
 * frames. Integrating analytically (instead of velocity * dt per frame) makes
 * the total glide identical on 60, 90 and 120 Hz displays.
 */
export function flingDistance(velocity: number, frames = 1): number {
  if (!Number.isFinite(velocity) || !Number.isFinite(frames) || frames <= 0) return 0;
  const k = -Math.log(TOUCH_FLING_DECAY_PER_FRAME) / TOUCH_FLING_FRAME_MS;
  const elapsed = frames * TOUCH_FLING_FRAME_MS;
  return (velocity * (1 - Math.exp(-k * elapsed))) / k;
}

/**
 * Release velocity (px/ms, positive = scrollTop increases) from recent finger
 * samples. Uses a time window so one short last event cannot cause a spike and
 * returns 0 when the finger rested before lifting.
 */
export function estimateTouchVelocity(samples: readonly TouchSample[], now: number): number {
  if (samples.length < 2) return 0;
  const last = samples[samples.length - 1];
  if (now - last.t > VELOCITY_STALE_MS) return 0;
  let first = last;
  for (let i = samples.length - 2; i >= 0; i -= 1) {
    if (last.t - samples[i].t > VELOCITY_WINDOW_MS) break;
    first = samples[i];
  }
  if (first === last) return 0;
  const span = Math.max(last.t - first.t, MIN_SAMPLE_SPAN_MS);
  return clampTouchVelocity(-(last.y - first.y) / span);
}

type ScrollTarget = HTMLElement;

const EXCLUDED_SELECTOR = [
  "input",
  "textarea",
  "select",
  "[contenteditable='true']",
  "[role='dialog']",
  "[aria-modal='true']",
  ".reelsContainer",
].join(",");

function eventTime(event: Event): number {
  const t = event.timeStamp;
  // Very old WebViews report epoch milliseconds; fall back to the monotonic clock.
  return t > 0 && t < 1e11 ? t : performance.now();
}

function isScrollableY(element: HTMLElement): boolean {
  const style = window.getComputedStyle(element);
  return /(auto|scroll|overlay)/.test(style.overflowY) &&
    element.scrollHeight > element.clientHeight + 1;
}

function isViewportLocked(): boolean {
  const html = window.getComputedStyle(document.documentElement).overflowY;
  if (html === "hidden" || html === "clip") return true;
  if (html !== "visible") return false;
  const body = window.getComputedStyle(document.body).overflowY;
  return body === "hidden" || body === "clip";
}

function isAtScrollBoundary(element: HTMLElement, direction: number): boolean {
  if (direction > 0) return element.scrollTop >= element.scrollHeight - element.clientHeight - 1;
  if (direction < 0) return element.scrollTop <= 0;
  return false;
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

  // Document scrolling: never hijack when a modal/menu locked the viewport or
  // when the page is not actually scrollable.
  if (isViewportLocked()) return null;
  const scrollingElement = document.scrollingElement;
  if (!(scrollingElement instanceof HTMLElement)) return null;
  return scrollingElement.scrollHeight > scrollingElement.clientHeight + 1 ? scrollingElement : null;
}

export function installCappedTouchScroll(): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") return () => {};

  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");

  let target: ScrollTarget | null = null;
  let tracking = false;
  let verticalGesture = false;
  let swallowTap = false;
  let startX = 0;
  let startY = 0;
  let lastY = 0;
  let samples: TouchSample[] = [];
  let velocity = 0;
  let carry = 0;
  let expectedTop = 0;
  let animationFrame = 0;
  let lastFrameTime = 0;
  let clickGuard: ((event: Event) => void) | null = null;
  let clickGuardTimer = 0;

  const stopFling = () => {
    if (animationFrame) window.cancelAnimationFrame(animationFrame);
    animationFrame = 0;
    velocity = 0;
    carry = 0;
    lastFrameTime = 0;
  };

  const endFling = () => {
    stopFling();
    target = null;
  };

  const releaseGesture = () => {
    tracking = false;
    verticalGesture = false;
    swallowTap = false;
    target = null;
    samples = [];
  };

  const disarmClickGuard = () => {
    if (clickGuard) document.removeEventListener("click", clickGuard, true);
    if (clickGuardTimer) window.clearTimeout(clickGuardTimer);
    clickGuard = null;
    clickGuardTimer = 0;
  };

  // The tap that only stops a running fling must not open a product card.
  const armClickGuard = () => {
    disarmClickGuard();
    clickGuard = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      disarmClickGuard();
    };
    document.addEventListener("click", clickGuard, true);
    clickGuardTimer = window.setTimeout(disarmClickGuard, 400);
  };

  // scrollTop is an integer on some Android WebViews: keep the fractional part.
  const applyScroll = (element: ScrollTarget, delta: number) => {
    const desired = delta + carry;
    const whole = Math.trunc(desired);
    if (whole === 0) {
      carry = desired;
      return;
    }
    const before = element.scrollTop;
    element.scrollTop = before + whole;
    const after = element.scrollTop;
    expectedTop = after;
    carry = after - before === whole ? desired - whole : 0;
  };

  const startFling = (element: ScrollTarget, initialVelocity: number) => {
    target = element;
    velocity = initialVelocity;
    carry = 0;
    expectedTop = element.scrollTop;
    lastFrameTime = performance.now();
    const step = (now: number) => {
      const el = target;
      if (!el || !el.isConnected || document.visibilityState === "hidden") {
        endFling();
        return;
      }
      // The app (route/tab change, scrollTo(0)) moved the container: do not fight it.
      if (Math.abs(el.scrollTop - expectedTop) > EXTERNAL_SCROLL_TOLERANCE_PX) {
        endFling();
        return;
      }
      const elapsed = Math.min(32, Math.max(1, now - lastFrameTime));
      lastFrameTime = now;
      const frames = elapsed / TOUCH_FLING_FRAME_MS;
      applyScroll(el, flingDistance(velocity, frames));
      velocity = decayTouchVelocity(velocity, frames);
      if (Math.abs(velocity) < TOUCH_FLING_STOP_PX_PER_MS || isAtScrollBoundary(el, velocity)) {
        endFling();
        return;
      }
      animationFrame = window.requestAnimationFrame(step);
    };
    animationFrame = window.requestAnimationFrame(step);
  };

  const onTouchStart = (event: TouchEvent) => {
    const wasFlinging = animationFrame !== 0;
    stopFling();
    releaseGesture();
    if (event.touches.length !== 1) return;
    // Reduced motion: leave scrolling entirely to the browser.
    if (reducedMotion?.matches) return;

    const touch = event.touches[0];
    const resolved = resolvePageScrollTarget(event.target);
    if (!resolved) return;

    target = resolved;
    tracking = true;
    swallowTap = wasFlinging;
    startX = touch.clientX;
    startY = touch.clientY;
    lastY = touch.clientY;
    samples = [{ y: touch.clientY, t: eventTime(event) }];
  };

  const onTouchMove = (event: TouchEvent) => {
    const el = target;
    if (!tracking || !el) return;
    // Pinch / second finger: end our tracking so lastY cannot jump later.
    if (event.touches.length !== 1) {
      releaseGesture();
      return;
    }
    const touch = event.touches[0];

    if (!verticalGesture) {
      const totalX = touch.clientX - startX;
      const totalY = touch.clientY - startY;
      if (Math.abs(totalX) < DIRECTION_SLOP_PX && Math.abs(totalY) < DIRECTION_SLOP_PX) return;
      if (Math.abs(totalX) > Math.abs(totalY) * 1.15) {
        // Horizontal gallery / carousel: stay out of the way.
        releaseGesture();
        return;
      }
      verticalGesture = true;
      swallowTap = false;
    }

    // The browser already owns this gesture (native scroll started): scrolling
    // here too would double the distance, so hand it back completely.
    if (!event.cancelable) {
      releaseGesture();
      return;
    }

    const deltaY = touch.clientY - lastY;
    if (deltaY === 0) return;
    lastY = touch.clientY;
    const now = eventTime(event);

    // At a page edge hand the gesture back to the browser (overscroll, Telegram
    // swipe-to-close) instead of swallowing it.
    if (isAtScrollBoundary(el, -deltaY)) {
      samples = [{ y: touch.clientY, t: now }];
      carry = 0;
      return;
    }

    event.preventDefault();
    samples.push({ y: touch.clientY, t: now });
    if (samples.length > MAX_SAMPLES) samples.shift();
    applyScroll(el, -deltaY);
  };

  const onTouchEnd = (event: TouchEvent) => {
    const el = target;
    if (tracking && swallowTap && !verticalGesture) {
      event.stopPropagation();
      armClickGuard();
    }
    const releaseVelocity = tracking && verticalGesture && el
      ? estimateTouchVelocity(samples, eventTime(event))
      : 0;
    releaseGesture();
    if (!el || Math.abs(releaseVelocity) < TOUCH_FLING_STOP_PX_PER_MS) return;
    if (isAtScrollBoundary(el, releaseVelocity)) return;
    startFling(el, releaseVelocity);
  };

  const onTouchCancel = () => {
    releaseGesture();
    stopFling();
  };

  document.addEventListener("touchstart", onTouchStart, { capture: true, passive: true });
  document.addEventListener("touchmove", onTouchMove, { capture: true, passive: false });
  document.addEventListener("touchend", onTouchEnd, { capture: true, passive: true });
  document.addEventListener("touchcancel", onTouchCancel, { capture: true, passive: true });

  return () => {
    document.removeEventListener("touchstart", onTouchStart, true);
    document.removeEventListener("touchmove", onTouchMove, true);
    document.removeEventListener("touchend", onTouchEnd, true);
    document.removeEventListener("touchcancel", onTouchCancel, true);
    disarmClickGuard();
    releaseGesture();
    stopFling();
  };
}
