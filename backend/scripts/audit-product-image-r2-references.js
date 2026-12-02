"use strict";

// Read-only audit: compare every product image URL stored in products.image/images
// with the corresponding public R2 object. This script never writes to either store.
const { createClient } = require("@supabase/supabase-js");

const PAGE_SIZE = 500;
const CONCURRENCY = 8;

function required(name) {
  const value = String(process.env[name] || "").trim();
  if (!value) throw new Error("Missing required environment variable: " + name);
  return value.replace(/\/+$/, "");
}

function r2UrlForProductImage(raw, publicBase) {
  try {
    const url = new URL(String(raw || "").trim());
    if (url.protocol !== "https:") return null;
    if (url.hostname === "media.gulii.uz" && url.pathname.startsWith("/product-images/products/")) {
      return url.toString();
    }
    if (!url.hostname.endsWith(".supabase.co")) return null;
    const match = url.pathname.match(/^\/storage\/v1\/object\/public\/product-images\/(products\/.+)$/);
    if (!match) return null;
    return publicBase + "/product-images/" + match[1] + url.search;
  } catch {
    return null;
  }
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
  const refs = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase.from("products")
      .select("id,name,image,images")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error("Products read failed: " + error.message);
    const rows = Array.isArray(data) ? data : [];
    for (const row of rows) {
      const values = [row.image, ...(Array.isArray(row.images) ? row.images : [])];
      for (const raw of values) {
        const value = String(raw || "").trim();
        if (!value) continue;
        const r2Url = r2UrlForProductImage(value, publicBase);
        if (r2Url) refs.push({ productId: row.id, productName: row.name, sourceUrl: value, r2Url });
      }
    }
    if (rows.length < PAGE_SIZE) break;
  }

  const unique = new Map();
  for (const ref of refs) {
    const key = ref.sourceUrl;
    if (!unique.has(key)) unique.set(key, { ...ref, products: new Set() });
    unique.get(key).products.add(String(ref.productId));
  }
  const entries = [...unique.values()];
  const checked = await mapLimit(entries, CONCURRENCY, async (entry) => {
    try {
      const response = await fetch(entry.r2Url, { method: "HEAD", redirect: "follow" });
      return {
        sourceUrl: entry.sourceUrl,
        r2Url: entry.r2Url,
        status: response.status,
        exists: response.ok,
        products: [...entry.products],
      };
    } catch (error) {
      return {
        sourceUrl: entry.sourceUrl,
        r2Url: entry.r2Url,
        status: "NETWORK_ERROR",
        exists: false,
        error: String(error?.message || error).slice(0, 180),
        products: [...entry.products],
      };
    }
  });

  const found = checked.filter((x) => x.exists).length;
  const missing = checked.filter((x) => !x.exists);
  process.stdout.write(JSON.stringify({
    mode: "READ_ONLY_R2_PRODUCT_REFERENCE_AUDIT",
    product_image_references: refs.length,
    unique_image_urls: entries.length,
    r2_objects_found: found,
    r2_objects_missing_or_unreachable: missing.length,
    products_with_any_image_reference: new Set(refs.map((x) => String(x.productId))).size,
    missing_examples: missing.slice(0, 40),
    safety: {
      supabase_database_modified: false,
      supabase_storage_modified: false,
      r2_objects_written: false,
      r2_objects_deleted: false,
    },
  }, null, 2) + "\n");
}
main().catch((error) => {
  process.stderr.write("PRODUCT_IMAGE_R2_REFERENCE_AUDIT_FAILED: " + error.message + "\n");
  process.exitCode = 1;
});
