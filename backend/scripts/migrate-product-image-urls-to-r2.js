#!/usr/bin/env node
"use strict";

// Product-only URL metadata migration to already-copied R2 objects.
// Dry-run is the default. Never deletes or modifies Supabase Storage objects.
const { createClient } = require("@supabase/supabase-js");
const { createR2MediaStorage } = require("../r2MediaStorage.js");

function required(name) {
  const value = String(process.env[name] || "").trim();
  if (!value) throw new Error("Missing required environment variable: " + name);
  return value;
}
function getR2Key(value, supabaseOrigin) {
  let url;
  try { url = new URL(String(value || "")); } catch { return null; }
  if (url.origin !== supabaseOrigin) return null;
  const marker = "/storage/v1/object/public/product-images/";
  const index = url.pathname.indexOf(marker);
  if (index < 0) return null;
  const sourceKey = url.pathname.slice(index + marker.length);
  if (!sourceKey.startsWith("products/")) return null;
  const decoded = sourceKey.split("/").map((part) => decodeURIComponent(part));
  if (decoded.some((part) => !part || part === "." || part === "..")) throw new Error("Unsafe product image key");
  return "product-images/" + decoded.join("/");
}
async function main() {
  const supabaseUrl = required("SUPABASE_URL");
  const supabaseKey = String(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!supabaseKey) throw new Error("Missing SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY");
  const supabase = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const supabaseOrigin = new URL(supabaseUrl).origin;
  const r2 = createR2MediaStorage({ config: {
    endpoint: required("R2_ENDPOINT"), bucket: String(process.env.R2_PUBLIC_BUCKET_NAME || process.env.R2_BUCKET_NAME || "").trim() || required("R2_PUBLIC_BUCKET_NAME"),
    accessKeyId: required("R2_ACCESS_KEY_ID"), secretAccessKey: required("R2_SECRET_ACCESS_KEY"),
    publicBase: required("R2_PUBLIC_URL"),
  } });
  const apply = String(process.env.MIGRATE_PRODUCT_IMAGE_URLS_CONFIRM || "").toLowerCase() === "true";
  const { data, error } = await supabase.from("products").select("id, product_code, image, images");
  if (error) throw error;
  let inspected = 0, rewritten = 0, unchanged = 0, missingR2 = 0;
  for (const product of data || []) {
    inspected++;
    let changed = false;
    let hasMissingR2Object = false;
    let image = product.image;
    const images = Array.isArray(product.images) ? [...product.images] : [];
    const candidates = [{ value: product.image, set: (url) => { image = url; } }, ...images.map((value, index) => ({ value, set: (url) => { images[index] = url; } }))];
    for (const candidate of candidates) {
      const key = getR2Key(candidate.value, supabaseOrigin);
      if (!key) continue;
      try {
        await r2.headObject(key);
        const nextUrl = r2.publicObjectUrl(key);
        if (nextUrl !== candidate.value) { candidate.set(nextUrl); changed = true; }
      } catch (headError) {
        if (headError.status !== 404) throw headError;
        missingR2++;
        hasMissingR2Object = true;
        process.stdout.write(JSON.stringify({ id: product.id, product_code: product.product_code, status: "SKIP_MISSING_R2_OBJECT", key }) + "\n");
      }
    }
    // Never leave a product with a partly migrated gallery.
    if (hasMissingR2Object) { unchanged++; continue; }
    if (!changed) { unchanged++; continue; }
    if (apply) {
      const { error: updateError } = await supabase.from("products").update({ image, images }).eq("id", product.id);
      if (updateError) throw new Error("Product " + product.id + " update failed: " + updateError.message);
    }
    rewritten++;
    process.stdout.write(JSON.stringify({ id: product.id, product_code: product.product_code, status: apply ? "UPDATED" : "DRY_RUN_WOULD_UPDATE" }) + "\n");
  }
  process.stdout.write(JSON.stringify({
    mode: apply ? "UPDATE_DATABASE_URLS_ONLY" : "DRY_RUN_NO_DATABASE_WRITES",
    inspected, rewritten, unchanged, missingR2,
    safety: { products_only: true, banners_touched: false, supabase_storage_objects_deleted: false, supabase_storage_objects_modified: false, only_image_url_fields_updated: true }
  }, null, 2) + "\n");
}
main().catch((error) => { process.stderr.write("PRODUCT_IMAGE_R2_URL_MIGRATION_FAILED: " + error.message + "\n"); process.exitCode = 1; });
