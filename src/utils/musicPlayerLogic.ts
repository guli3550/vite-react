export const BGM_ENABLED_KEY = "guli_bgm_enabled";
export const BGM_VOLUME_KEY = "guli_bgm_volume";
export const BGM_STICKER_POS_KEY = "guli_bgm_sticker_pos";
export const DEFAULT_BGM_VOLUME = 0.45;
export const RESTORE_BGM_VOLUME = 0.35;
export const DEFAULT_STICKER_TOP = 78;
export const STICKER_TRIGGER_SIZE = 44;
export const STICKER_EDGE_MARGIN = 12;
export const STICKER_MIN_TOP = 76;
export const STICKER_BOTTOM_MARGIN = 82;
export const STICKER_DOCK_HEIGHT = 258;

export type StickerSide = "left" | "right";

export interface StickerPosition {
  side: StickerSide;
  top: number;
}

export interface MusicStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface MusicPlaybackContext {
  splashFinished: boolean;
  userEnabled: boolean;
  pauseReasonsCount: number;
  pageHidden: boolean;
  volume: number;
}

export function clampVolume(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return DEFAULT_BGM_VOLUME;
  const clamped = Math.min(1, Math.max(0, num));
  return Math.round(clamped * 100) / 100;
}

export function readSavedMusicPrefs(storage?: MusicStorageLike | null): {
  enabled: boolean;
  volume: number;
} {
  if (!storage) {
    return { enabled: true, volume: DEFAULT_BGM_VOLUME };
  }
  try {
    const rawEnabled = storage.getItem(BGM_ENABLED_KEY);
    const enabled = rawEnabled === "0" ? false : true;

    const rawVol = storage.getItem(BGM_VOLUME_KEY);
    const parsedVol = rawVol === null ? DEFAULT_BGM_VOLUME : parseFloat(rawVol);
    const volume = clampVolume(parsedVol);

    return { enabled, volume };
  } catch {
    return { enabled: true, volume: DEFAULT_BGM_VOLUME };
  }
}

/**
 * Resolves initial playback state when entering Guli Market: always enabled on
 * fresh entry while preserving the user's preferred non-zero volume.
 */
export function readEntryMusicPrefs(storage?: MusicStorageLike | null): {
  enabled: boolean;
  volume: number;
} {
  const saved = readSavedMusicPrefs(storage);
  return {
    enabled: true,
    volume: saved.volume > 0 ? saved.volume : DEFAULT_BGM_VOLUME,
  };
}

export function saveMusicPrefs(
  storage: MusicStorageLike | null | undefined,
  prefs: { enabled?: boolean; volume?: number }
): void {
  if (!storage) return;
  try {
    if (typeof prefs.enabled === "boolean") {
      storage.setItem(BGM_ENABLED_KEY, prefs.enabled ? "1" : "0");
    }
    if (typeof prefs.volume === "number") {
      storage.setItem(BGM_VOLUME_KEY, String(clampVolume(prefs.volume)));
    }
  } catch {}
}

/**
 * Computes normalized 0..1 volume from a pointer Y position on a vertical track.
 * Top of track = 1 (100%), Bottom of track = 0 (0%).
 */
export function computeVerticalSliderValue(
  clientY: number,
  rectTop: number,
  rectHeight: number
): number {
  if (!Number.isFinite(clientY) || !Number.isFinite(rectTop) || !Number.isFinite(rectHeight) || rectHeight <= 0) {
    return DEFAULT_BGM_VOLUME;
  }
  const ratioFromTop = (clientY - rectTop) / rectHeight;
  const normalized = 1 - Math.min(1, Math.max(0, ratioFromTop));
  // Snap cleanly to 2% increments for tactile mobile dragging
  const stepped = Math.round(normalized * 50) / 50;
  return clampVolume(stepped);
}

export function shouldBackgroundMusicPlay(ctx: MusicPlaybackContext): boolean {
  if (!ctx.userEnabled) return false;
  if (ctx.pauseReasonsCount > 0) return false;
  if (ctx.pageHidden) return false;
  if (clampVolume(ctx.volume) <= 0) return false;
  return true;
}

/**
 * Filters out non-activation touch events (touchstart, touch pointerdown, wheel)
 * so unprivileged calls never race ahead of trusted activation events (touchend, click).
 */
export function isTrustedUnlockEvent(eventType: string, pointerType?: string): boolean {
  if (eventType === "touchstart" || eventType === "wheel") return false;
  if (eventType === "pointerdown" && pointerType === "touch") return false;
  return (
    eventType === "touchend" ||
    eventType === "pointerup" ||
    eventType === "mouseup" ||
    eventType === "click" ||
    eventType === "keydown" ||
    eventType === "mousedown" ||
    eventType === "pointerdown"
  );
}

export function shouldAutoRecoverPlayback(
  ctx: MusicPlaybackContext & { userExplicitlyPaused: boolean; wasUnlocked: boolean }
): boolean {
  if (!ctx.wasUnlocked || ctx.userExplicitlyPaused) return false;
  return shouldBackgroundMusicPlay(ctx);
}

export function nextToggleState(current: {
  userEnabled: boolean;
  volume: number;
}): { nextEnabled: boolean; nextVolume: number } {
  const safeVol = clampVolume(current.volume);
  if (current.userEnabled && safeVol > 0) {
    return { nextEnabled: false, nextVolume: safeVol };
  }
  return {
    nextEnabled: true,
    nextVolume: safeVol > 0 ? safeVol : RESTORE_BGM_VOLUME,
  };
}

export function clampStickerPosition(params: {
  left: number;
  top: number;
  viewportWidth: number;
  viewportHeight: number;
  triggerSize?: number;
  edgeMargin?: number;
  minTop?: number;
  bottomMargin?: number;
}): { left: number; top: number } {
  const triggerSize = params.triggerSize ?? STICKER_TRIGGER_SIZE;
  const edgeMargin = params.edgeMargin ?? STICKER_EDGE_MARGIN;
  const minTop = params.minTop ?? STICKER_MIN_TOP;
  const bottomMargin = params.bottomMargin ?? STICKER_BOTTOM_MARGIN;

  const maxLeft = Math.max(edgeMargin, params.viewportWidth - triggerSize - edgeMargin);
  const maxTop = Math.max(minTop, params.viewportHeight - triggerSize - bottomMargin);

  const safeLeft = Number.isFinite(params.left) ? params.left : maxLeft;
  const safeTop = Number.isFinite(params.top) ? params.top : DEFAULT_STICKER_TOP;

  return {
    left: Math.round(Math.min(maxLeft, Math.max(edgeMargin, safeLeft))),
    top: Math.round(Math.min(maxTop, Math.max(minTop, safeTop))),
  };
}

/**
 * Snaps the draggable sticker to the left or right edge using the horizontal
 * center of the screen (viewportWidth / 2) as the boundary.
 */
export function snapStickerToEdge(params: {
  left: number;
  top: number;
  viewportWidth: number;
  viewportHeight: number;
  triggerSize?: number;
  edgeMargin?: number;
  minTop?: number;
  bottomMargin?: number;
}): { side: StickerSide; left: number; top: number } {
  const triggerSize = params.triggerSize ?? STICKER_TRIGGER_SIZE;
  const edgeMargin = params.edgeMargin ?? STICKER_EDGE_MARGIN;

  const clamped = clampStickerPosition(params);
  const centerX = clamped.left + triggerSize / 2;
  const midpointX = params.viewportWidth / 2;
  const side: StickerSide = centerX < midpointX ? "left" : "right";
  const snappedLeft =
    side === "left"
      ? edgeMargin
      : Math.max(edgeMargin, Math.round(params.viewportWidth - triggerSize - edgeMargin));

  return {
    side,
    left: snappedLeft,
    top: clamped.top,
  };
}

export function computeExpandedDockTop(params: {
  stickerTop: number;
  viewportHeight: number;
  dockHeight?: number;
  minTop?: number;
  bottomMargin?: number;
}): { top: number; openUpward: boolean } {
  const dockHeight = params.dockHeight ?? STICKER_DOCK_HEIGHT;
  const minTop = params.minTop ?? STICKER_MIN_TOP;
  const bottomMargin = params.bottomMargin ?? STICKER_BOTTOM_MARGIN;

  const maxBottom = Math.max(minTop + dockHeight, params.viewportHeight - bottomMargin);
  const maxAllowedTop = Math.max(minTop, maxBottom - dockHeight);
  const safeStickerTop = Number.isFinite(params.stickerTop) ? params.stickerTop : DEFAULT_STICKER_TOP;
  const openUpward = safeStickerTop > maxAllowedTop;

  return {
    top: Math.round(Math.min(maxAllowedTop, Math.max(minTop, safeStickerTop))),
    openUpward,
  };
}

export function readSavedStickerPos(storage?: MusicStorageLike | null): StickerPosition {
  const fallback: StickerPosition = { side: "right", top: DEFAULT_STICKER_TOP };
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(BGM_STICKER_POS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<StickerPosition>;
    const side: StickerSide = parsed?.side === "left" ? "left" : "right";
    const top =
      typeof parsed?.top === "number" && Number.isFinite(parsed.top)
        ? Math.max(STICKER_MIN_TOP, Math.round(parsed.top))
        : DEFAULT_STICKER_TOP;
    return { side, top };
  } catch {
    return fallback;
  }
}

export function saveStickerPos(
  storage: MusicStorageLike | null | undefined,
  pos: StickerPosition
): void {
  if (!storage) return;
  try {
    storage.setItem(
      BGM_STICKER_POS_KEY,
      JSON.stringify({
        side: pos.side === "left" ? "left" : "right",
        top: Math.round(pos.top),
      })
    );
  } catch {}
}

