import test from "node:test";
import assert from "node:assert/strict";
import {
  buildProductQueryKey,
  getCachedProductQuery,
  invalidateProductQueryCache,
  runDeduplicatedProductQuery,
  setCachedProductQuery,
} from "../src/utils/productQueryCache.ts";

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

test("product query cache persists between app/WebView instances", () => {
  withStorage((storage) => {
    const key = buildProductQueryKey({ category: "Barchasi", limit: 40, offset: 0 });
    const payload = { rows: [{ id: "p1" }], hasMore: true };
    setCachedProductQuery(key, payload, 10_000);
    assert.deepEqual(getCachedProductQuery(key, 11_000), payload);
    assert.ok(storage.has("guli_product_query_cache_v2"));
    invalidateProductQueryCache();
    assert.equal(getCachedProductQuery(key, 11_000), null);
  });
});

test("expired and future-dated product cache entries are rejected", () => {
  withStorage(() => {
    const key = "expired";
    setCachedProductQuery(key, { rows: [{ id: "p1" }], hasMore: false }, 1_000);
    assert.equal(getCachedProductQuery(key, 1_000 + 12 * 60 * 60 * 1000), null);
    setCachedProductQuery(key, { rows: [{ id: "p2" }], hasMore: false }, 99_000);
    assert.equal(getCachedProductQuery(key, 1_000), null);
  });
});

test("deduplicated queries reuse persistent cached data without another request", async () => {
  withStorage(async () => {
    const key = "persisted-query";
    setCachedProductQuery(key, { rows: [{ id: "cached" }], hasMore: false }, Date.now());
    let calls = 0;
    const result = await runDeduplicatedProductQuery(key, async () => {
      calls += 1;
      return { rows: [{ id: "network" }], hasMore: false };
    });
    assert.equal(calls, 0);
    assert.equal(result.rows[0].id, "cached");
  });
});
