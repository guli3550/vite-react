"use strict";

// Read-only audit of 400/800/1600 WebP derivatives for active storefront products.
// No database rows or R2 objects are written, updated, or deleted.
const { createClient } = require("@supabase/supabase-js");

const PAGE_SIZE = 500;
const CONCURRENCY = 8;
const WIDTHS = [400, 800, 1600];
// Same rewrite as src/utils/resolvePublicMediaUrl.ts: the storefront serves these via media.gulii.uz.
const R2_DEVELOPMENT_HOST = "pub-03a02e4eb19747dfb7e440384ccc3a7f.r2.dev";

function required(name) {
  const value = String(process.env[name] || "").trim();
  if (!value) throw new Error("Missing required environment variable: " + name);
  return value.replace(/\/+$/, "");
}

function toR2Url(raw, publicBase) {
  try {
    const url = new URL(String(raw || "").trim());
    if (url.protocol !== "https:") return null;
    if (url.hostname === "media.gulii.uz" && url.pathname.startsWith("/product-images/products/")) {
      return url.toString();
    }
    if (url.hostname === R2_DEVELOPMENT_HOST && url.pathname.startsWith("/product-images/products/")) {
      return "https://media.gulii.uz" + url.pathname + url.search;
    }
    if (!url.hostname.endsWith(".supabase.co")) return null;
    const match = url.pathname.match(/^\/storage\/v1\/object\/public\/product-images\/(products\/.+)$/);
    if (!match) return null;
    return publicBase + "/product-images/" + match[1] + url.search;
  } catch {
    return null;
  }
}

function variantUrl(original1600Url, width) {
  const url = new URL(original1600Url);
  if (!/-1600\.webp$/i.test(url.pathname)) return null;
  url.pathname = url.pathname.replace(/-1600\.webp$/i, "-" + width + ".webp");
  return url.toString();
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = next++;
      if (index >= items.length) return;
      results[index] = await worker(items[index]);
    }
  }));
  return results;
}

async function main() {
  const supabase = createClient(required("SUPABASE_URL"), required("SUPABASE_SECRET_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const publicBase = required("R2_PUBLIC_URL");
  const products = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase.from("products")
      .select("id,name,image,images")
      .eq("active", true)
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error("Active products read failed: " + error.message);
    const rows = Array.isArray(data) ? data : [];
    products.push(...rows);
    if (rows.length < PAGE_SIZE) break;
  }

  const refs = [];
  for (const product of products) {
    const values = [product.image, ...(Array.isArray(product.images) ? product.images : [])];
    for (const raw of values) {
      const sourceUrl = String(raw || "").trim();
      if (!sourceUrl) continue;
      const r2Url = toR2Url(sourceUrl, publicBase);
      if (!r2Url) {
        refs.push({ productId: product.id, productName: product.name, sourceUrl, unsupported: true });
        continue;
      }
      const url = new URL(r2Url);
      if (!/-1600\.webp$/i.test(url.pathname)) {
        refs.push({ productId: product.id, productName: product.name, sourceUrl, r2Url, legacy: true });
        continue;
      }
      refs.push({ productId: product.id, productName: product.name, sourceUrl, r2Url });
    }
  }

  const unique = new Map();
  for (const ref of refs) {
    if (ref.legacy || ref.unsupported) continue;
    if (!unique.has(ref.r2Url)) unique.set(ref.r2Url, { ...ref, products: new Set() });
    unique.get(ref.r2Url).products.add(String(ref.productId));
  }

  const checks = [];
  for (const entry of unique.values()) {
    for (const width of WIDTHS) checks.push({ ...entry, width, url: variantUrl(entry.r2Url, width) });
  }
  const checked = await mapLimit(checks, CONCURRENCY, async (item) => {
    try {
      const response = await fetch(item.url, { method: "HEAD", redirect: "follow" });
      return { ...item, status: response.status, exists: response.ok };
    } catch (error) {
      return { ...item, status: "NETWORK_ERROR", exists: false, error: String(error?.message || error).slice(0, 180) };
    }
  });

  const missing = checked.filter((item) => !item.exists);
  const byWidth = Object.fromEntries(WIDTHS.map((width) => {
    const rows = checked.filter((item) => item.width === width);
    return [width, { checked: rows.length, found: rows.filter((item) => item.exists).length, missing: rows.filter((item) => !item.exists).length }];
  }));
  const completeImages = [...unique.values()].filter((entry) =>
    WIDTHS.every((width) => checked.some((item) => item.r2Url === entry.r2Url && item.width === width && item.exists))
  ).length;

  process.stdout.write(JSON.stringify({
    mode: "READ_ONLY_ACTIVE_PRODUCT_R2_WEBP_VARIANT_AUDIT",
    active_products: products.length,
    active_products_with_image_references: new Set(refs.map((item) => String(item.productId))).size,
    image_references: refs.length,
    unique_1600_webp_source_images: unique.size,
    variants_expected_per_source: WIDTHS.length,
    variants_checked: checked.length,
    by_width: byWidth,
    source_images_with_all_three_variants: completeImages,
    source_images_missing_one_or_more_variants: unique.size - completeImages,
    legacy_or_nonresponsive_references: refs.filter((item) => item.legacy || item.unsupported).map((item) => ({
      productId: item.productId, productName: item.productName, sourceUrl: item.sourceUrl,
      reason: item.legacy ? "URL does not use the -1600.webp responsive pipeline" : "URL is not a supported public R2/Supabase product image",
    })),
    missing_variant_examples: missing.slice(0, 100).map((item) => ({
      productId: item.productId, productName: item.productName, width: item.width,
      url: item.url, status: item.status, error: item.error || null,
    })),
    safety: {
      supabase_database_modified: false,
      supabase_storage_modified: false,
      r2_objects_written: false,
      r2_objects_deleted: false,
    },
  }, null, 2) + "\n");
}

main().catch((error) => {
  process.stderr.write("ACTIVE_PRODUCT_R2_WEBP_VARIANT_AUDIT_FAILED: " + error.message + "\n");
  process.exitCode = 1;
});
