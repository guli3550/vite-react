import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  clampSnowDelta,
  computeFlakeCount,
  computeSnowMasterOpacity,
  computeWindVelocity,
  createSnowflake,
  resolveSnowPalette,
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

  it("fades snow in smoothly when music starts and fades out gracefully when paused", () => {
    let opacity = 0;
    for (let i = 0; i < 60; i++) {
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
