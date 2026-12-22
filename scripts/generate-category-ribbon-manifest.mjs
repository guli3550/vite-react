// Build-time generator for the bundled homepage category-ribbon manifest.
// One small read-only Supabase REST request per BUILD (never per visitor).
// Failure is non-fatal: the previously committed/generated file is kept.
// After generating, image URLs are HEAD-checked for availability. One 400px
// WebP is then GET-probed twice to verify Cloudflare edge caching (HEAD alone
// is not a reliable cache test because Cloudflare may report DYNAMIC for HEAD).
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { buildCategoryRibbonManifest, buildProfileProductsManifest } = require("../backend/categoryRibbonManifest.js");

const here = dirname(fileURLToPath(import.meta.url));
const outFile = resolve(here, "../src/data/categoryRibbonManifest.ts");
const profileOutFile = resolve(here, "../src/data/profileProductsManifest.ts");

const DEFAULT_SUPABASE_URL = "https://qttwufydrvdwmhxcpgjb.supabase.co";
// Public publishable key (same one api/_catalog.js uses); RLS is the security boundary.
const DEFAULT_PUBLISHABLE_KEY = "sb_publishable_L0uxrZ6QTpHQUyWVDqfRdg_DTLXuqHX";
const COLUMNS = "id,product_code,name,title,category,price,old_price,image,images,description,sizes,colors,rating,reviews,stock,featured,active,sort_order,created_at";
const MEDIA_PREFIX = "https://media.gulii.uz/product-images/products/";

async function verifyImages(manifest) {
  const counts = new Map();
  const urls = new Set();
  for (const item of manifest.items) {
    counts.set(item.category, (counts.get(item.category) || 0) + 1);
    urls.add(item.image);
    if (/-1600\.webp$/i.test(item.image)) {
      for (const width of [400, 800]) urls.add(item.image.replace(/-1600\.webp$/i, `-${width}.webp`));
    }
  }
  for (const [category, count] of counts) console.log(`[ribbon-verify] category ${category}: ${count} products`);

  const list = [...urls];
  let ok = 0;
  let fail = 0;
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const url = list[next];
      next += 1;
      const label = url.startsWith(MEDIA_PREFIX) ? url.slice(MEDIA_PREFIX.length) : url;
      try {
        const response = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(8000) });
        const type = response.headers.get("content-type") || "-";
        const good = response.status === 200 && /^image\//i.test(type);
        if (good) ok += 1;
        else fail += 1;
        console.log(
          `[ribbon-verify] ${good ? "OK  " : "FAIL"} ${response.status} ${type} cache=${response.headers.get("cache-control") || "-"} ${label}`,
        );
      } catch (error) {
        fail += 1;
        console.log(`[ribbon-verify] FAIL ERR ${error && error.message ? error.message : error} ${label}`);
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  console.log(`[ribbon-verify] summary ok=${ok} fail=${fail} total=${list.length}`);
  return list;
}

async function verifyEdgeCache(urls) {
  const sample = urls.find((url) => /-400\.webp$/i.test(url)) || urls.find((url) => /\.webp$/i.test(url));
  if (!sample) {
    console.warn("[ribbon-cache] skipped: no WebP image available");
    return;
  }
  const probe = async () => {
    const response = await fetch(sample, { signal: AbortSignal.timeout(15000) });
    const cacheStatus = response.headers.get("cf-cache-status") || "-";
    const cacheControl = response.headers.get("cache-control") || "-";
    const contentType = response.headers.get("content-type") || "-";
    const good = response.status === 200 && /^image\//i.test(contentType);
    await response.arrayBuffer();
    return { status: response.status, cacheStatus, cacheControl, good };
  };
  try {
    const first = await probe();
    const second = await probe();
    const passed = first.good && second.good && second.cacheStatus.toUpperCase() === "HIT";
    console.log("[ribbon-cache] " + (passed ? "PASS" : "WARN") + " first=" + first.cacheStatus + " second=" + second.cacheStatus + " status=" + second.status + " cache=" + second.cacheControl);
    if (!passed) console.warn("[ribbon-cache] Edge HIT not confirmed. Check the Cloudflare Cache Rule match and GET cache eligibility.");
  } catch (error) {
    console.warn("[ribbon-cache] probe failed:", error && error.message ? error.message : error);
  }
}

async function main() {
  const base = String(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL).trim().replace(/\/$/, "");
  const key = String(
    process.env.SUPABASE_PUBLISHABLE_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      DEFAULT_PUBLISHABLE_KEY,
  ).trim();

  const url = `${base}/rest/v1/products?select=${COLUMNS}&active=eq.true&order=created_at.desc&limit=1000`;
  const response = await fetch(url, {
    headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: "application/json" },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`Supabase REST HTTP ${response.status}`);
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error("Unexpected Supabase response");

  const manifest = buildCategoryRibbonManifest(rows);
  if (manifest.items.length === 0) throw new Error("Manifest is empty; keeping existing file");

  const raw = JSON.stringify(manifest);
  const source = `// AUTO-GENERATED by scripts/generate-category-ribbon-manifest.mjs during \`npm run build\`.
// Do not edit by hand. Refreshed at runtime from the R2 CDN (see src/utils/categoryRibbon.ts).
import { parseCategoryRibbonManifest, type CategoryRibbonManifest } from "../utils/categoryRibbonCore.ts";

const RAW = ${JSON.stringify(raw)};

export const BUNDLED_CATEGORY_RIBBON_MANIFEST: CategoryRibbonManifest =
  parseCategoryRibbonManifest(JSON.parse(RAW)) ?? {
    version: 1,
    generatedAt: "1970-01-01T00:00:00.000Z",
    items: [],
  };
`;
  writeFileSync(outFile, source, "utf8");
  console.log(`[category-ribbon] bundled manifest: ${manifest.items.length} products`);

  const profileManifest = buildProfileProductsManifest(rows);
  const profileSource = `// AUTO-GENERATED by scripts/generate-category-ribbon-manifest.mjs during npm run build.
export const BUNDLED_PROFILE_PRODUCTS_MANIFEST = ${JSON.stringify(profileManifest)} as const;
`;
  writeFileSync(profileOutFile, profileSource, "utf8");
  console.log(`[profile-products] bundled manifest: ${profileManifest.items.length} active products`);

  try {
    const verifiedUrls = await verifyImages(manifest);
    await verifyEdgeCache(verifiedUrls);
  } catch (error) {
    console.warn("[ribbon-verify] skipped:", error && error.message ? error.message : error);
  }
}

main().catch((error) => {
  console.error("[category-ribbon] manifest generation failed:", error && error.message ? error.message : error);
  if (process.env.REQUIRE_CATEGORY_RIBBON_MANIFEST === "1") process.exitCode = 1;
});
