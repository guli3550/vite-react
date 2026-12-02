#!/usr/bin/env node
"use strict";

// Product-only, non-destructive copy from Supabase product-images/products
// to the production public R2 bucket. Banners and every other bucket/prefix
// are intentionally excluded. Dry-run is the default.
const crypto = require("node:crypto");
const { createClient } = require("@supabase/supabase-js");
const { createR2MediaStorage } = require("../r2MediaStorage.js");

const SOURCE_BUCKET = "product-images";
const SOURCE_PREFIX = "products";
const TARGET_PREFIX = "product-images/products";
const PAGE_SIZE = 100;

function required(name) {
  const value = String(process.env[name] || "").trim();
  if (!value) throw new Error("Missing required environment variable: " + name);
  return value;
}
function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}
function isFolder(entry) {
  return entry && entry.id == null && entry.metadata == null;
}
async function listProductObjects(storage) {
  const objects = [];
  const pending = [SOURCE_PREFIX];
  const visited = new Set();
  while (pending.length) {
    const prefix = pending.pop();
    if (visited.has(prefix)) continue;
    visited.add(prefix);
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const { data, error } = await storage.from(SOURCE_BUCKET).list(prefix, {
        limit: PAGE_SIZE,
        offset,
        sortBy: { column: "name", order: "asc" },
      });
      if (error) throw new Error("Supabase list " + prefix + ": " + error.message);
      const entries = Array.isArray(data) ? data : [];
      for (const entry of entries) {
        const name = String(entry?.name || "");
        if (!name || name === "." || name === ".." || name.includes("\\") || /[\\u0000-\\u001f\\u007f]/.test(name)) {
          throw new Error("Unsafe product image object name");
        }
        if (isFolder(entry)) {
          pending.push(prefix + "/" + name);
        } else {
          objects.push({
            key: prefix + "/" + name,
            metadata: entry.metadata || {},
          });
        }
      }
      if (entries.length < PAGE_SIZE) break;
    }
  }
  return objects;
}
async function readR2(r2, key) {
  const response = await fetch(r2.signedReadUrl(key, 300));
  if (!response.ok) {
    const error = new Error("R2 read-back failed for " + key + " (HTTP " + response.status + ")");
    error.status = response.status;
    throw error;
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  return { bytes, sha256: sha256(bytes) };
}
async function migrateOne({ supabase, r2, object, dryRun }) {
  const targetKey = TARGET_PREFIX + "/" + object.key.slice((SOURCE_PREFIX + "/").length);
  if (dryRun) {
    return { key: object.key, targetKey, bytes: Number(object.metadata.size || 0), copied: false, verified: false };
  }

  const { data, error } = await supabase.storage.from(SOURCE_BUCKET).download(object.key);
  if (error || !data) throw new Error("Supabase download failed for " + object.key + ": " + (error?.message || "empty body"));
  const sourceBytes = Buffer.from(await data.arrayBuffer());
  const sourceHash = sha256(sourceBytes);
  const expectedSize = Number(object.metadata.size ?? object.metadata.contentLength);
  if (Number.isFinite(expectedSize) && expectedSize >= 0 && sourceBytes.length !== expectedSize) {
    throw new Error("Supabase source size mismatch for " + object.key);
  }

  try {
    const existingHead = await r2.headObject(targetKey);
    const existing = await readR2(r2, targetKey);
    if (existingHead.contentLength != null && existingHead.contentLength !== existing.bytes.length) {
      throw new Error("Existing R2 HEAD/read-back size mismatch for " + targetKey);
    }
    if (existing.bytes.length !== sourceBytes.length || existing.sha256 !== sourceHash) {
      throw new Error("Existing R2 object differs from Supabase; refusing overwrite: " + targetKey);
    }
    return { key: object.key, targetKey, bytes: sourceBytes.length, copied: false, verified: true };
  } catch (error) {
    if (error.status !== 404) throw error;
  }

  const contentType = String(object.metadata.mimetype || object.metadata.contentType || "image/webp");
  await r2.uploadObject(targetKey, sourceBytes, {
    contentType,
    cacheControl: "public, max-age=31536000, immutable",
  });
  const head = await r2.headObject(targetKey);
  if (head.contentLength !== sourceBytes.length) throw new Error("R2 HEAD size mismatch for " + targetKey);
  const readBack = await readR2(r2, targetKey);
  if (readBack.bytes.length !== sourceBytes.length || readBack.sha256 !== sourceHash) {
    throw new Error("R2 SHA-256 verification failed for " + targetKey);
  }
  return { key: object.key, targetKey, bytes: sourceBytes.length, copied: true, verified: true };
}

async function main() {
  const supabase = createClient(required("SUPABASE_URL"), required("SUPABASE_SECRET_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const r2 = createR2MediaStorage({
    config: {
      endpoint: required("R2_ENDPOINT"),
      bucket: required("R2_PUBLIC_BUCKET_NAME"),
      accessKeyId: required("R2_ACCESS_KEY_ID"),
      secretAccessKey: required("R2_SECRET_ACCESS_KEY"),
      publicBase: required("R2_PUBLIC_URL"),
    },
  });
  const dryRun = String(process.env.MIGRATE_PRODUCT_IMAGES_CONFIRM || "").toLowerCase() !== "true";
  const objects = await listProductObjects(supabase.storage);
  let copied = 0;
  let verified = 0;
  let bytes = 0;
  for (const object of objects) {
    const result = await migrateOne({ supabase, r2, object, dryRun });
    copied += result.copied ? 1 : 0;
    verified += result.verified ? 1 : 0;
    bytes += result.bytes;
    process.stdout.write(JSON.stringify(result) + "\n");
  }
  process.stdout.write(JSON.stringify({
    mode: dryRun ? "DRY_RUN_NO_FILE_WRITES" : "COPY_AND_READBACK_SHA256_VERIFY",
    source: SOURCE_BUCKET + "/" + SOURCE_PREFIX,
    target: TARGET_PREFIX,
    objects: objects.length,
    bytes,
    copied,
    verified,
    safety: {
      scope: "product-images/products only",
      banners_included: false,
      other_buckets_touched: false,
      supabase_objects_modified: false,
      supabase_objects_deleted: false,
      supabase_database_modified: false,
    },
  }, null, 2) + "\n");
}
main().catch((error) => {
  process.stderr.write("PRODUCT_IMAGE_R2_MIGRATION_FAILED: " + error.message + "\n");
  process.exitCode = 1;
});
