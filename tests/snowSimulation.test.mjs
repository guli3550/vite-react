import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  SNOW_QUALITY_PROFILES,
  SNOW_SUPPRESS_SELECTOR,
  clampSnowDelta,
  computeFlakeCount,
  computeQualityFlakeCount,
  computeSnowMasterOpacity,
  computeSnowPixelRatio,
  computeWindVelocity,
  createSnowflake,
  isSnowInteractionBusy,
  nextSnowQualityTier,
  pickInitialSnowQuality,
  resolveSnowPalette,
  shouldResizeSnowCanvas,
  shouldSnowfallRender,
  stepSnowflake,
} from "../src/utils/snowSimulation.ts";

describe("snowSimulation density, opacity envelope, and delta safety", () => {
  it("scales flake count tastefully for mobile and desktop without clutter", () => {
    const mobileCount = computeFlakeCount(390, 844);
    assert.ok(mobileCount >= 44 && mobileCount <= 56);

    const desktopCount = computeFlakeCount(1440, 900);
    assert.ok(desktopCount >= 76 && desktopCount <= 88);

    assert.equal(computeFlakeCount(4000, 3000), 88);
    assert.equal(computeFlakeCount(100, 100), 44);
  });

  it("clamps frame delta to prevent teleportation on background resume", () => {
    assert.equal(clampSnowDelta(0.016), 0.016);
    assert.equal(clampSnowDelta(2.5), 0.05);
    assert.equal(clampSnowDelta(-0.1), 0);
    assert.equal(clampSnowDelta(Number.NaN), 0);
  });

  it("fades snow in gradually when active and fades out gracefully when paused", () => {
    let opacity = 0;
    // After ~0.5s (30 frames), snow is still gently emerging
    for (let i = 0; i < 30; i++) {
      opacity = computeSnowMasterOpacity(opacity, true, 0.016);
    }
    assert.ok(opacity > 0.2 && opacity < 0.45);

    // By ~1.8s (115 frames total), snow reaches full opacity smoothly
    for (let i = 0; i < 85; i++) {
      opacity = computeSnowMasterOpacity(opacity, true, 0.016);
    }
    assert.equal(opacity, 1);

    // Pausing stops abrupt disappearance and dissolves smoothly
    const midFade = computeSnowMasterOpacity(1, false, 0.05);
    assert.ok(midFade < 1 && midFade > 0.9);

    for (let i = 0; i < 40; i++) {
      opacity = computeSnowMasterOpacity(opacity, false, 0.05);
    }
    assert.equal(opacity, 0);
  });

  it("renders snow on the loading splash screen and syncs with active playback afterward", () => {
    assert.equal(
      shouldSnowfallRender({
        splashFinished: false,
        isAudiblyActive: false,
        userEnabled: true,
        volume: 0.45,
        pauseReasonCount: 0,
        pageHidden: false,
      }),
      true
    );

    assert.equal(
      shouldSnowfallRender({
        splashFinished: true,
        isAudiblyActive: true,
        userEnabled: true,
        volume: 0.45,
        pauseReasonCount: 0,
        pageHidden: false,
      }),
      true
    );

    assert.equal(
      shouldSnowfallRender({
        splashFinished: true,
        isAudiblyActive: false,
        userEnabled: true,
        volume: 0.45,
        pauseReasonCount: 0,
        pageHidden: false,
      }),
      false
    );

    assert.equal(
      shouldSnowfallRender({
        splashFinished: false,
        isAudiblyActive: false,
        userEnabled: true,
        volume: 0.45,
        pauseReasonCount: 0,
        pageHidden: true,
      }),
      false
    );
  });
});

describe("snowSimulation dual-theme legibility & particle motion", () => {
  it("provides distinct legible frost palettes for both light and dark modes", () => {
    const light = resolveSnowPalette("light");
    const dark = resolveSnowPalette("dark");
    assert.notEqual(light.midColor, dark.midColor);
    assert.notEqual(light.crystalRim, dark.crystalRim);
    assert.ok(dark.coreColor.includes("255, 255, 255"));
    assert.ok(light.midColor.includes("86, 142, 206"));
  });

  it("advances flakes downward with horizontal wrap and top respawn", () => {
    const deterministicRng = () => 0.9; // foreground layer
    const flake = createSnowflake(400, 800, false, deterministicRng);
    const startY = flake.y;

    stepSnowflake(flake, 0.05, 1.5, 400, 800, deterministicRng);
    assert.ok(flake.y > startY);
    assert.ok(Number.isFinite(computeWindVelocity(1.5)));

    // Force bottom exit and verify top respawn
    flake.y = 850;
    stepSnowflake(flake, 0.05, 2.0, 400, 800, deterministicRng);
    assert.ok(flake.y < 0);

    // Force horizontal exit and verify seamless wrap
    flake.x = 450;
    stepSnowflake(flake, 0.02, 2.0, 400, 800, deterministicRng);
    assert.ok(flake.x < 0);
  });
});

describe("snowSimulation performance tiers (keeps scrolling and taps smooth)", () => {
  it("draws far fewer flakes per frame than the old 44..88 range on every tier", () => {
    const normalMobile = computeQualityFlakeCount(390, 844, "normal");
    const lowMobile = computeQualityFlakeCount(390, 844, "low");
    const minimalMobile = computeQualityFlakeCount(390, 844, "minimal");

    assert.ok(normalMobile < computeFlakeCount(390, 844));
    assert.ok(normalMobile > lowMobile && lowMobile > minimalMobile);
    assert.ok(minimalMobile >= SNOW_QUALITY_PROFILES.minimal.minFlakes);
    assert.ok(computeQualityFlakeCount(4000, 3000, "normal") <= 88);
    assert.ok(computeQualityFlakeCount(100, 100, "minimal") >= 8);
  });

  it("caps the frame rate below display refresh and slows further while busy", () => {
    for (const tier of ["normal", "low", "minimal"]) {
      const profile = SNOW_QUALITY_PROFILES[tier];
      assert.ok(profile.frameIntervalMs >= 1000 / 30 - 0.001);
      assert.ok(profile.busyFrameIntervalMs > profile.frameIntervalMs);
    }
  });

  it("caps canvas pixel ratio so 3x phone screens do not render 9x pixels", () => {
    assert.equal(computeSnowPixelRatio(3, "normal"), 1.5);
    assert.equal(computeSnowPixelRatio(2, "normal"), 1.5);
    assert.equal(computeSnowPixelRatio(3, "low"), 1);
    assert.equal(computeSnowPixelRatio(1, "normal"), 1);
    assert.equal(computeSnowPixelRatio(Number.NaN, "normal"), 1);
    assert.equal(computeSnowPixelRatio(0, "minimal"), 1);
  });

  it("starts budget phones, data-saver and reduced-motion users on the low tier", () => {
    assert.equal(pickInitialSnowQuality({ hardwareConcurrency: 8, deviceMemory: 8 }), "normal");
    assert.equal(pickInitialSnowQuality({ hardwareConcurrency: 4, deviceMemory: 8 }), "low");
    assert.equal(pickInitialSnowQuality({ hardwareConcurrency: 8, deviceMemory: 2 }), "low");
    assert.equal(pickInitialSnowQuality({ saveData: true }), "low");
    assert.equal(pickInitialSnowQuality({ reducedMotion: true }), "low");
    assert.equal(pickInitialSnowQuality({}), "normal");
    assert.equal(pickInitialSnowQuality({ hardwareConcurrency: null, deviceMemory: null }), "normal");
  });

  it("ignores address-bar sized height changes but resizes on real layout changes", () => {
    const prev = { width: 390, height: 844 };
    assert.equal(shouldResizeSnowCanvas(prev, { width: 390, height: 800 }), false);
    assert.equal(shouldResizeSnowCanvas(prev, { width: 390, height: 844 }), false);
    assert.equal(shouldResizeSnowCanvas(prev, { width: 844, height: 390 }), true);
    assert.equal(shouldResizeSnowCanvas(prev, { width: 390, height: 600 }), true);
    assert.equal(shouldResizeSnowCanvas({ width: 0, height: 0 }, prev), true);
  });

  it("treats recent scroll/touch (and the boot window) as busy", () => {
    assert.equal(isSnowInteractionBusy(1000, 900), true);
    assert.equal(isSnowInteractionBusy(1000, 700), false);
    // boot grace: interaction timestamp set in the future
    assert.equal(isSnowInteractionBusy(1000, 3500), true);
    assert.equal(isSnowInteractionBusy(Number.NaN, 0), false);
  });

  it("steps one tier down on sustained slow frames and never steps back up", () => {
    assert.equal(nextSnowQualityTier("normal", { avgWorkMs: 1, avgGapMs: 34 }), "normal");
    assert.equal(nextSnowQualityTier("normal", { avgWorkMs: 6, avgGapMs: 34 }), "low");
    assert.equal(nextSnowQualityTier("normal", { avgWorkMs: 1, avgGapMs: 80 }), "low");
    assert.equal(nextSnowQualityTier("low", { avgWorkMs: 6, avgGapMs: 50 }), "minimal");
    assert.equal(nextSnowQualityTier("minimal", { avgWorkMs: 20, avgGapMs: 200 }), "minimal");
    assert.equal(nextSnowQualityTier("low", { avgWorkMs: 0.5, avgGapMs: 30 }), "low");
    assert.equal(nextSnowQualityTier("normal", { avgWorkMs: Number.NaN, avgGapMs: Number.NaN }), "normal");
  });

  it("exposes the full-screen page selector used to stop drawing hidden snow", () => {
    for (const cls of [
      ".reelsPageActive",
      ".chatPageActive",
      ".profileSettingsPage",
      ".gsModalOverlay",
      ".guliProfileModalOverlay",
    ]) {
      assert.ok(SNOW_SUPPRESS_SELECTOR.includes(cls));
    }
  });
});
