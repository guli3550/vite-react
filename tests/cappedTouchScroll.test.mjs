import test from "node:test";
import assert from "node:assert/strict";
import {
  clampTouchVelocity,
  decayTouchVelocity,
  estimateTouchVelocity,
  flingDistance,
  MAX_TOUCH_FLING_PX_PER_MS,
  TOUCH_FLING_DECAY_PER_FRAME,
  TOUCH_FLING_FRAME_MS,
} from "../src/utils/cappedTouchScroll.ts";

test("tuning constants stay at the agreed test values", () => {
  assert.equal(MAX_TOUCH_FLING_PX_PER_MS, 1.45);
  assert.equal(TOUCH_FLING_DECAY_PER_FRAME, 0.95);
});

test("caps positive and negative fling velocity", () => {
  assert.equal(clampTouchVelocity(8), MAX_TOUCH_FLING_PX_PER_MS);
  assert.equal(clampTouchVelocity(-8), -MAX_TOUCH_FLING_PX_PER_MS);
  assert.equal(clampTouchVelocity(0.4), 0.4);
});

test("normalizes invalid velocity to zero", () => {
  assert.equal(clampTouchVelocity(Number.NaN), 0);
  assert.equal(clampTouchVelocity(Number.POSITIVE_INFINITY), 0);
});

test("decays momentum monotonically", () => {
  const first = decayTouchVelocity(1, 1);
  const second = decayTouchVelocity(first, 1);
  assert.equal(first, TOUCH_FLING_DECAY_PER_FRAME);
  assert.ok(second < first && second > 0);
});

test("does not amplify velocity for invalid frame counts", () => {
  assert.equal(decayTouchVelocity(0.5, 0), 0.5);
  assert.equal(decayTouchVelocity(0.5, -1), 0.5);
});

test("release velocity is capped for a very fast flick", () => {
  const samples = [
    { y: 600, t: 0 },
    { y: 400, t: 40 },
    { y: 200, t: 80 },
  ];
  assert.equal(estimateTouchVelocity(samples, 84), MAX_TOUCH_FLING_PX_PER_MS);
});

test("release velocity ignores a tiny last event (no spike)", () => {
  const samples = [
    { y: 500, t: 0 },
    { y: 490, t: 16 },
    { y: 480, t: 32 },
    { y: 478, t: 33 },
  ];
  const v = estimateTouchVelocity(samples, 36);
  assert.ok(v > 0.5 && v < 0.8, `unexpected velocity ${v}`);
});

test("slow drags still glide a little", () => {
  const samples = [
    { y: 100, t: 0 },
    { y: 95, t: 25 },
    { y: 90, t: 50 },
  ];
  const v = estimateTouchVelocity(samples, 55);
  assert.ok(v > 0.15 && v < 0.25, `unexpected velocity ${v}`);
});

test("a finger that rested before lifting does not fling", () => {
  const samples = [
    { y: 300, t: 0 },
    { y: 200, t: 50 },
    { y: 100, t: 100 },
  ];
  assert.equal(estimateTouchVelocity(samples, 300), 0);
});

test("samples older than the window are ignored", () => {
  const samples = [
    { y: 1000, t: 0 },
    { y: 300, t: 200 },
    { y: 290, t: 250 },
  ];
  const v = estimateTouchVelocity(samples, 255);
  assert.ok(Math.abs(v - 0.2) < 1e-9, `unexpected velocity ${v}`);
});

test("needs at least two samples", () => {
  assert.equal(estimateTouchVelocity([], 0), 0);
  assert.equal(estimateTouchVelocity([{ y: 1, t: 0 }], 5), 0);
});

function simulate(startVelocity, dtMs, totalMs) {
  let v = startVelocity;
  let distance = 0;
  for (let t = 0; t < totalMs; t += dtMs) {
    const frames = dtMs / TOUCH_FLING_FRAME_MS;
    distance += flingDistance(v, frames);
    v = decayTouchVelocity(v, frames);
  }
  return distance;
}

test("glide distance is identical on 60, 90 and 120 Hz", () => {
  const d60 = simulate(1.2, 1000 / 60, 2000);
  const d90 = simulate(1.2, 1000 / 90, 2000);
  const d120 = simulate(1.2, 1000 / 120, 2000);
  assert.ok(Math.abs(d60 - d120) < 0.5, `${d60} vs ${d120}`);
  assert.ok(Math.abs(d60 - d90) < 0.5, `${d60} vs ${d90}`);
});

test("maximum glide stays bounded for the capped velocity", () => {
  const total = simulate(MAX_TOUCH_FLING_PX_PER_MS, 1000 / 60, 5000);
  assert.ok(total > 400 && total < 470, `unexpected total ${total}`);
});

test("flingDistance rejects invalid input", () => {
  assert.equal(flingDistance(Number.NaN, 1), 0);
  assert.equal(flingDistance(1, 0), 0);
  assert.equal(flingDistance(1, -2), 0);
});
