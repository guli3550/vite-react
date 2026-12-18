import test from "node:test";
import assert from "node:assert/strict";
import { chooseRibbonWidth } from "../src/utils/ribbonImageWidth.ts";

const good = { cssWidth: 150, dpr: 3, effectiveType: "4g", deviceMemory: 8, cores: 8 };

test("fast network + capable high-dpi device gets the 800px variant", () => {
  assert.equal(chooseRibbonWidth(good), 800);
});

test("slow network, save-data, low memory or few cores get the 400px variant", () => {
  assert.equal(chooseRibbonWidth({ ...good, effectiveType: "3g" }), 400);
  assert.equal(chooseRibbonWidth({ ...good, effectiveType: "slow-2g" }), 400);
  assert.equal(chooseRibbonWidth({ ...good, saveData: true }), 400);
  assert.equal(chooseRibbonWidth({ ...good, deviceMemory: 2 }), 400);
  assert.equal(chooseRibbonWidth({ ...good, cores: 2 }), 400);
});

test("low-dpi screens never need more than 400px", () => {
  assert.equal(chooseRibbonWidth({ cssWidth: 150, dpr: 1 }), 400);
  assert.equal(chooseRibbonWidth({ cssWidth: 150, dpr: 2 }), 400);
});
