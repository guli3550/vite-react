import test from "node:test";
import assert from "node:assert/strict";
import { getCachedBanners, setCachedBanners } from "../src/utils/bannerCache.ts";

function withStorage(run) {
  const values = new Map();
  const previous = globalThis.window;
  globalThis.window = { localStorage: {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  } };
  try { run(values); } finally {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  }
}

test("banner cache survives app restart and filters inactive banners", () => {
  withStorage((storage) => {
    const banners = [{ id: "active", active: true }, { id: "inactive", active: false }];
    setCachedBanners(banners, 20_000);
    assert.deepEqual(getCachedBanners(21_000), [{ id: "active", active: true }]);
    assert.ok(storage.has("guli_home_banners_v1"));
  });
});

test("expired banner cache is ignored", () => {
  withStorage(() => {
    setCachedBanners([{ id: "old", active: true }], 1_000);
    assert.deepEqual(getCachedBanners(1_000 + 24 * 60 * 60 * 1000), []);
  });
});
