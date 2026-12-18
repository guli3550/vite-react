import test from "node:test";
import assert from "node:assert/strict";
import { pickNextReveal, pickNextRotation } from "../src/utils/categoryRibbonCore.ts";

test("staged reveal opens categories one by one in order, then rotation starts at category 1", () => {
  const names = ["A", "B", "C"];
  const lengths = { A: 3, B: 2, C: 3 };
  const revealed = {};
  const events = [];

  for (let i = 0; i < 3; i += 1) {
    const name = pickNextReveal(names, lengths, revealed);
    revealed[name] = true;
    events.push(`reveal ${name}`);
  }
  assert.equal(pickNextReveal(names, lengths, revealed), null);

  const indices = {};
  let cursor = 0;
  for (let i = 0; i < 4; i += 1) {
    const step = pickNextRotation(names, lengths, indices, cursor, () => false);
    cursor = step.nextCursor;
    indices[step.category] = step.index;
    events.push(`${step.category}:${step.index}`);
  }
  assert.deepEqual(events, ["reveal A", "reveal B", "reveal C", "A:1", "B:1", "C:1", "A:2"]);
});

test("categories without images are never revealed and never block the reveal", () => {
  const names = ["A", "Empty", "C"];
  const lengths = { A: 1, Empty: 0, C: 2 };
  const revealed = {};
  assert.equal(pickNextReveal(names, lengths, revealed), "A");
  revealed.A = true;
  assert.equal(pickNextReveal(names, lengths, revealed), "C");
  revealed.C = true;
  assert.equal(pickNextReveal(names, lengths, revealed), null);
});
