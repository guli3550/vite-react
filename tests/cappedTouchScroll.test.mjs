import test from "node:test";
import assert from "node:assert/strict";
import {
  clampTouchVelocity,
  decayTouchVelocity,
  MAX_TOUCH_FLING_PX_PER_MS,
  TOUCH_FLING_DECAY_PER_FRAME,
} from "../src/utils/cappedTouchScroll.ts";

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
