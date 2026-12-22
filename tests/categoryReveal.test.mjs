import test from "node:test";
import assert from "node:assert/strict";
import { pickNextRotation } from "../src/utils/categoryRibbonCore.ts";

// All cards show image #1 immediately (indices start at 0). Afterwards exactly one
// card changes per 3 s tick: cat1 -> img2, cat2 -> img2, ... then wraps.
test("after the initial display the first change is category 1 -> its 2nd image", () => {
  const names = ["A", "B", "C"];
  const lengths = { A: 3, B: 2, C: 3 };
  const indices = {};
  let cursor = 0;
  const events = [];
  for (let i = 0; i < 7; i += 1) {
    const step = pickNextRotation(names, lengths, indices, cursor, () => false);
    cursor = step.nextCursor;
    indices[step.category] = step.index;
    events.push(`${step.category}:${step.index}`);
  }
  assert.deepEqual(events, ["A:1", "B:1", "C:1", "A:2", "B:0", "C:2", "A:0"]);
});
