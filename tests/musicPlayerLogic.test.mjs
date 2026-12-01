import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  BGM_ENABLED_KEY,
  BGM_STICKER_POS_KEY,
  BGM_VOLUME_KEY,
  DEFAULT_BGM_VOLUME,
  DEFAULT_STICKER_TOP,
  RESTORE_BGM_VOLUME,
  clampStickerPosition,
  clampVolume,
  computeExpandedDockTop,
  computeVerticalSliderValue,
  isTrustedUnlockEvent,
  nextToggleState,
  readEntryMusicPrefs,
  readSavedMusicPrefs,
  readSavedStickerPos,
  saveMusicPrefs,
  saveStickerPos,
  shouldAutoRecoverPlayback,
  shouldBackgroundMusicPlay,
  snapStickerToEdge,
} from "../src/utils/musicPlayerLogic.ts";

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, val) {
      map.set(key, String(val));
    },
  };
}

describe("musicPlayerLogic volume & vertical slider math", () => {
  it("clamps volume between 0 and 1 and recovers from invalid inputs", () => {
    assert.equal(clampVolume(0.45), 0.45);
    assert.equal(clampVolume(-0.3), 0);
    assert.equal(clampVolume(1.8), 1);
    assert.equal(clampVolume(Number.NaN), DEFAULT_BGM_VOLUME);
  });

  it("maps top pointer position to 100% and bottom pointer position to 0% (never inverted)", () => {
    // Track starts at y=100, height=100 (100px..200px)
    assert.equal(computeVerticalSliderValue(100, 100, 100), 1);
    assert.equal(computeVerticalSliderValue(200, 100, 100), 0);
    assert.equal(computeVerticalSliderValue(150, 100, 100), 0.5);
    assert.equal(computeVerticalSliderValue(120, 100, 100), 0.8);
    // Out-of-bounds clamping during fast drags
    assert.equal(computeVerticalSliderValue(40, 100, 100), 1);
    assert.equal(computeVerticalSliderValue(260, 100, 100), 0);
  });
});

describe("musicPlayerLogic playback state & user toggle", () => {
  it("respects user mute/off across splash, gestures, and contextual pauses", () => {
    assert.equal(
      shouldBackgroundMusicPlay({
        splashFinished: true,
        userEnabled: false,
        pauseReasonsCount: 0,
        pageHidden: false,
        volume: 0.6,
      }),
      false
    );

    assert.equal(
      shouldBackgroundMusicPlay({
        splashFinished: true,
        userEnabled: true,
        pauseReasonsCount: 1, // e.g., on Reels or Video Ad
        pageHidden: false,
        volume: 0.6,
      }),
      false
    );

    assert.equal(
      shouldBackgroundMusicPlay({
        splashFinished: true,
        userEnabled: true,
        pauseReasonsCount: 0,
        pageHidden: true,
        volume: 0.6,
      }),
      false
    );

    assert.equal(
      shouldBackgroundMusicPlay({
        splashFinished: true,
        userEnabled: true,
        pauseReasonsCount: 0,
        pageHidden: false,
        volume: 0,
      }),
      false
    );

    assert.equal(
      shouldBackgroundMusicPlay({
        splashFinished: true,
        userEnabled: true,
        pauseReasonsCount: 0,
        pageHidden: false,
        volume: 0.45,
      }),
      true
    );

    // Starts immediately on entry even before splash finishes
    assert.equal(
      shouldBackgroundMusicPlay({
        splashFinished: false,
        userEnabled: true,
        pauseReasonsCount: 0,
        pageHidden: false,
        volume: 0.45,
      }),
      true
    );
  });

  it("toggles cleanly and restores audible volume when turning back on from 0%", () => {
    const off = nextToggleState({ userEnabled: true, volume: 0.5 });
    assert.deepEqual(off, { nextEnabled: false, nextVolume: 0.5 });

    const backOn = nextToggleState({ userEnabled: false, volume: 0.5 });
    assert.deepEqual(backOn, { nextEnabled: true, nextVolume: 0.5 });

    const fromZero = nextToggleState({ userEnabled: true, volume: 0 });
    assert.deepEqual(fromZero, { nextEnabled: true, nextVolume: RESTORE_BGM_VOLUME });
  });

  it("persists and restores music preferences safely", () => {
    const storage = createMemoryStorage();
    assert.deepEqual(readSavedMusicPrefs(storage), {
      enabled: true,
      volume: DEFAULT_BGM_VOLUME,
    });

    saveMusicPrefs(storage, { enabled: false, volume: 0.28 });
    assert.equal(storage.getItem(BGM_ENABLED_KEY), "0");
    assert.equal(storage.getItem(BGM_VOLUME_KEY), "0.28");
    assert.deepEqual(readSavedMusicPrefs(storage), {
      enabled: false,
      volume: 0.28,
    });

    // Fresh entry to Guli Market re-enables autoplay with preserved audible volume
    assert.deepEqual(readEntryMusicPrefs(storage), {
      enabled: true,
      volume: 0.28,
    });
    saveMusicPrefs(storage, { enabled: false, volume: 0 });
    assert.deepEqual(readEntryMusicPrefs(storage), {
      enabled: true,
      volume: DEFAULT_BGM_VOLUME,
    });
  });

  it("filters out untrusted touchstart/wheel races and permits valid activation gestures", () => {
    assert.equal(isTrustedUnlockEvent("touchstart"), false);
    assert.equal(isTrustedUnlockEvent("wheel"), false);
    assert.equal(isTrustedUnlockEvent("pointerdown", "touch"), false);
    assert.equal(isTrustedUnlockEvent("pointerdown", "mouse"), true);
    assert.equal(isTrustedUnlockEvent("touchend"), true);
    assert.equal(isTrustedUnlockEvent("pointerup", "touch"), true);
    assert.equal(isTrustedUnlockEvent("click"), true);
    assert.equal(isTrustedUnlockEvent("keydown"), true);
  });

  it("auto-recovers unexpected pauses only when previously unlocked and not manually paused", () => {
    assert.equal(
      shouldAutoRecoverPlayback({
        splashFinished: true,
        userEnabled: true,
        pauseReasonsCount: 0,
        pageHidden: false,
        volume: 0.45,
        userExplicitlyPaused: false,
        wasUnlocked: true,
      }),
      true
    );

    // Never auto-recovers if user manually turned music off or a Video Ad/Reels paused it
    assert.equal(
      shouldAutoRecoverPlayback({
        splashFinished: true,
        userEnabled: true,
        pauseReasonsCount: 0,
        pageHidden: false,
        volume: 0.45,
        userExplicitlyPaused: true,
        wasUnlocked: true,
      }),
      false
    );
    assert.equal(
      shouldAutoRecoverPlayback({
        splashFinished: true,
        userEnabled: true,
        pauseReasonsCount: 1,
        pageHidden: false,
        volume: 0.45,
        userExplicitlyPaused: false,
        wasUnlocked: true,
      }),
      false
    );
  });
});

describe("musicPlayerLogic draggable sticker clamping & midpoint edge snapping", () => {
  it("clamps dragged coordinates cleanly inside header, bottom nav, and side safe margins", () => {
    const clampedOutOfBounds = clampStickerPosition({
      left: -50,
      top: 10,
      viewportWidth: 390,
      viewportHeight: 844,
    });
    assert.deepEqual(clampedOutOfBounds, { left: 12, top: 76 });

    const clampedBottomRight = clampStickerPosition({
      left: 500,
      top: 900,
      viewportWidth: 390,
      viewportHeight: 844,
    });
    assert.deepEqual(clampedBottomRight, { left: 334, top: 718 });
  });

  it("snaps strictly to left or right straight edge using viewport midpoint as boundary", () => {
    // Viewport width 400 -> midpoint = 200. Trigger width = 44 -> centerX = left + 22.
    // left = 177 => centerX = 199 < 200 => snaps LEFT edge, preserving vertical Y
    const leftSnap = snapStickerToEdge({
      left: 177,
      top: 320,
      viewportWidth: 400,
      viewportHeight: 800,
    });
    assert.deepEqual(leftSnap, { side: "left", left: 12, top: 320 });

    // left = 178 => centerX = 200 >= 200 => snaps RIGHT edge (400 - 44 - 12 = 344)
    const rightSnap = snapStickerToEdge({
      left: 178,
      top: 320,
      viewportWidth: 400,
      viewportHeight: 800,
    });
    assert.deepEqual(rightSnap, { side: "right", left: 344, top: 320 });
  });

  it("keeps expanded volume dock inside viewport bounds when sticker sits low", () => {
    const lowSticker = computeExpandedDockTop({
      stickerTop: 620,
      viewportHeight: 800,
      dockHeight: 258,
      minTop: 76,
      bottomMargin: 82,
    });
    assert.equal(lowSticker.openUpward, true);
    assert.equal(lowSticker.top, 460); // 800 - 82 - 258

    const highSticker = computeExpandedDockTop({
      stickerTop: 80,
      viewportHeight: 800,
      dockHeight: 258,
      minTop: 76,
      bottomMargin: 82,
    });
    assert.equal(highSticker.openUpward, false);
    assert.equal(highSticker.top, 80);
  });

  it("persists and restores snapped side & vertical offset", () => {
    const storage = createMemoryStorage();
    assert.deepEqual(readSavedStickerPos(storage), {
      side: "right",
      top: DEFAULT_STICKER_TOP,
    });

    saveStickerPos(storage, { side: "left", top: 284 });
    assert.ok(storage.getItem(BGM_STICKER_POS_KEY));
    assert.deepEqual(readSavedStickerPos(storage), { side: "left", top: 284 });
  });
});

