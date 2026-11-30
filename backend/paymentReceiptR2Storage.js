"use strict";

// Private Cloudflare R2 storage for payment receipts.
// New uploads go to R2. Reads prefer R2 and fall back to legacy Supabase
// objects so older orders remain viewable during/after migration.
const {
  uploadMedia,
  createPrivateReadUrl,
  deleteMedia,
  getR2Storage,
  objectKey,
} = require("./r2StorageRuntime");

const SOURCE_BUCKET = "payment-receipts";

function cleanPath(value) {
  return String(value || "").trim().replace(/^[/]+/, "");
}

async function receiptExistsInR2(path) {
  const clean = cleanPath(path);
  if (!clean) return false;
  try {
    const storage = getR2Storage(SOURCE_BUCKET);
    const head = await storage.headObject(objectKey(SOURCE_BUCKET, clean));
    return Boolean(head && Number(head.contentLength) >= 0);
  } catch {
    return false;
  }
}

async function uploadReceiptToR2(path, body, contentType) {
  const clean = cleanPath(path);
  const result = await uploadMedia(SOURCE_BUCKET, clean, body, {
    contentType: contentType || "application/octet-stream",
    cacheControl: "private, no-store",
  });
  return { key: clean, head: result.head };
}

async function getReceiptR2SignedUrl(path, expiresIn = 900) {
  // Cloudflare R2 presigned GET URLs in this runtime are limited to 1–3600s.
  // Clamp callers defensively so one overly long TTL cannot hide an existing receipt.
  const requestedTtl = Number(expiresIn);
  const ttl = Number.isFinite(requestedTtl)
    ? Math.min(3600, Math.max(1, Math.floor(requestedTtl)))
    : 900;
  // Generate the private GET signature directly. A preceding HEAD request is
  // not required for a signed URL and can incorrectly suppress a valid receipt
  // when the R2 credentials permit object reads but HEAD checks are unavailable.
  const clean = cleanPath(path).replace(new RegExp("^" + SOURCE_BUCKET + "/"), "");
  if (!clean) return "";
  return createPrivateReadUrl(SOURCE_BUCKET, clean, ttl);
}

async function deleteReceiptFromR2(path) {
  const clean = cleanPath(path);
  if (!clean || !(await receiptExistsInR2(clean))) return false;
  await deleteMedia(SOURCE_BUCKET, clean);
  return true;
}

module.exports = {
  SOURCE_BUCKET,
  cleanReceiptPath: cleanPath,
  receiptExistsInR2,
  uploadReceiptToR2,
  getReceiptR2SignedUrl,
  deleteReceiptFromR2,
};
