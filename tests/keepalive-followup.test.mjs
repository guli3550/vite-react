import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { reviewCountOf, ratingOf } from "../src/utils/productRating.ts";

const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");

test("missing review data is shown as 0, never NaN or invented", () => {
  for (const v of [undefined, null, "", "abc", NaN, -1, 0]) {
    assert.equal(reviewCountOf(v), 0);
    assert.equal(ratingOf(v), 0);
  }
  assert.equal(reviewCountOf("3"), 3);
  assert.equal(ratingOf("4.5"), 4.5);
  assert.ok(!app.includes(".id * 17) % 45"), "invented review count is still present");
  assert.ok(!app.includes(".rating : 5.0"), "default 5.0 rating is still present");
});

// Run the real loadProducts body from App.tsx with stubbed state.
function harness({ category = "Barchasi" } = {}) {
  const start = app.indexOf("useCallback(", app.indexOf("const loadProducts = ")) + "useCallback(".length;
  const end = app.indexOf("}, [selectedCategory, debouncedSearch]);", start) + 1;
  const js = ts.transpileModule(`const fn = ${app.slice(start, end)};`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const state = { products: [], snapshot: null };
  const pending = [];
  const ref = (current) => ({ current });
  const noop = () => {};
  const refs = {
    activeListKeyRef: ref(""), categoryListsRef: ref(new Map()), productsOffsetRef: ref(0),
    productsHasMoreRef: ref(true), productsLoadingMoreRef: ref(false),
    productsRecoveryTimerRef: ref(1), startupProductsReportedRef: ref(true),
  };
  const make = (selectedCategory) => {
    const deps = {
      ...refs, selectedCategory, debouncedSearch: "", API_URL: "", PRODUCTS_PAGE_SIZE: 10,
      buildProductQueryKey: (q) => JSON.stringify(q), getCachedProductQuery: () => null,
      runDeduplicatedProductQuery: () => new Promise((resolve, reject) => pending.push({ resolve, reject })),
      setProducts: (v) => { state.products = typeof v === "function" ? v(state.products) : v; },
      setHomeCatalogSnapshot: (v) => { state.snapshot = v; },
      setProductsHasMore: noop, setProductsError: noop, setProductsLoading: noop,
      setProductsLoadingMore: noop, markStartupPhase: noop, clearTimeout: noop,
    };
    return new Function(...Object.keys(deps), `${js}; return fn;`)(...Object.values(deps));
  };
  return { state, pending, load: make(category), make };
}

test("a failed old category request does not clear the current list", async () => {
  const h = harness({ category: "A" });
  const old = h.load();
  const current = h.make("B")();
  h.pending[1].resolve({ rows: [{ id: "b1" }], hasMore: false });
  await current;
  h.pending[0].reject(new Error("offline"));
  await old;
  assert.deepEqual(h.state.products, [{ id: "b1" }]);
});

test("a Home catalog refresh does not replace the selected category list", async () => {
  const h = harness({ category: "A" });
  const first = h.load();
  h.pending[0].resolve({ rows: [{ id: "a1" }], hasMore: false });
  await first;
  const refresh = h.load(true, false, true, true);
  h.pending[1].resolve({ rows: [{ id: "all1" }], hasMore: true });
  await refresh;
  assert.deepEqual(h.state.products, [{ id: "a1" }]);
  assert.deepEqual(h.state.snapshot, [{ id: "all1" }]);
});

test("a failed Home catalog refresh keeps the selected category list", async () => {
  const h = harness({ category: "A" });
  const first = h.load();
  h.pending[0].resolve({ rows: [{ id: "a1" }], hasMore: false });
  await first;
  const refresh = h.load(true, false, true, true);
  h.pending[1].reject(new Error("offline"));
  await refresh;
  assert.deepEqual(h.state.products, [{ id: "a1" }]);
});
