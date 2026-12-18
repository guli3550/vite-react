import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import {
  groupRibbonEntries,
  parseCategoryRibbonManifest,
  pickNextRotation,
} from "../src/utils/categoryRibbonCore.ts";

const require = createRequire(import.meta.url);
const { buildCategoryRibbonManifest, toMediaUrl } = require("../backend/categoryRibbonManifest.js");

function simulate(names, lengths, steps) {
  const indices = {};
  let cursor = 0;
  const order = [];
  for (let i = 0; i < steps; i += 1) {
    const step = pickNextRotation(names, lengths, indices, cursor, () => false);
    if (!step) break;
    cursor = step.nextCursor;
    indices[step.category] = step.index;
    order.push(`${step.category}:${step.index}`);
  }
  return order;
}

test("rotation changes exactly one card per tick, in category order, and wraps", () => {
  const order = simulate(["A", "B", "C"], { A: 3, B: 3, C: 3 }, 7);
  assert.deepEqual(order, ["A:1", "B:1", "C:1", "A:2", "B:2", "C:2", "A:0"]);
});

test("categories with a single image are skipped", () => {
  const order = simulate(["A", "B", "C"], { A: 1, B: 3, C: 2 }, 4);
  assert.deepEqual(order, ["B:1", "C:1", "B:2", "C:0"]);
});

test("broken images are skipped and nothing rotates when no category can", () => {
  const step = pickNextRotation(["A"], { A: 3 }, { A: 0 }, 0, (_c, i) => i === 1);
  assert.equal(step?.index, 2);
  assert.equal(pickNextRotation(["A"], { A: 1 }, {}, 0, () => false), null);
});

test("legacy category spellings share one card", () => {
  const mk = (id, category) => ({ id, category, image: `https://media.gulii.uz/product-images/products/${id}.webp`, product: { id } });
  const grouped = groupRibbonEntries(
    [mk("1", "Byustgalter"), mk("2", "Byusgalter"), mk("3", "Trusik"), mk("4", "Sexy Lady")],
    ["Byusgalter", "Tursik", "Sexy Lady", "Yangi"],
  );
  assert.equal(grouped.Byusgalter.length, 2);
  assert.equal(grouped.Tursik.length, 1);
  assert.equal(grouped["Sexy Lady"].length, 1);
  assert.deepEqual(grouped.Yangi, []);
});

test("manifest parser only accepts media.gulii.uz images and valid shape", () => {
  const ok = { id: "1", category: "Pijama", image: "https://media.gulii.uz/product-images/products/a.webp", product: { id: "1" } };
  const bad = { id: "2", category: "Pijama", image: "https://evil.example/a.webp", product: { id: "2" } };
  const parsed = parseCategoryRibbonManifest({ version: 1, generatedAt: "2026-12-18T00:00:00.000Z", items: [ok, bad, ok] });
  assert.equal(parsed?.items.length, 1);
  assert.equal(parseCategoryRibbonManifest({ version: 2, generatedAt: "x", items: [] }), null);
  assert.equal(parseCategoryRibbonManifest(null), null);
});

test("builder maps Supabase/r2.dev URLs to media.gulii.uz, orders newest first and caps per category", () => {
  assert.equal(
    toMediaUrl("https://qttwufydrvdwmhxcpgjb.supabase.co/storage/v1/object/public/product-images/products/x-1600.webp"),
    "https://media.gulii.uz/product-images/products/x-1600.webp",
  );
  assert.equal(
    toMediaUrl("https://pub-03a02e4eb19747dfb7e440384ccc3a7f.r2.dev/product-images/products/y.webp"),
    "https://media.gulii.uz/product-images/products/y.webp",
  );
  assert.equal(toMediaUrl("https://images.unsplash.com/photo"), "");

  const row = (id, category, created_at, image) => ({ id, category, created_at, image, images: [], price: 100, old_price: 200, active: true });
  const manifest = buildCategoryRibbonManifest(
    [
      row("old", "Trusik", "2026-08-01T00:00:00+00:00", "https://media.gulii.uz/product-images/products/1.webp"),
      row("new", "Tursik", "2026-12-01T00:00:00+00:00", "https://media.gulii.uz/product-images/products/2.webp"),
      row("mid", "Tursik", "2026-10-01T00:00:00+00:00", "https://media.gulii.uz/product-images/products/3.webp"),
      row("noimg", "Pijama", "2026-12-02T00:00:00+00:00", ""),
    ],
    { maxPerCategory: 2 },
  );
  assert.deepEqual(manifest.items.map((item) => item.id), ["new", "mid"]);
  assert.equal(manifest.items[0].category, "Tursik");
  assert.equal(manifest.items[0].product.discount, 50);
});
