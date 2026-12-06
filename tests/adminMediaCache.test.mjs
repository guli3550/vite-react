import test from "node:test";
import assert from "node:assert/strict";
import {
  ADMIN_MEDIA_LIMITS,
  chatMediaCacheKey,
  isCacheableAdminMime,
  planAdminMediaEviction,
  receiptCacheKey,
} from "../src/utils/adminMediaCache.ts";

test("chat media key is stable per signed token and ignores origin and query", () => {
  const token = "eyJwYXRoIjoibWVzc2FnZXMvMS9hLmpwZyJ9.c2lnbmF0dXJl";
  const relative = chatMediaCacheKey(`/api/chat/media-file/${token}`);
  assert.equal(relative, `chat:${token}`);
  assert.equal(chatMediaCacheKey(`https://api.example.uz/api/chat/media-file/${token}?download=1&name=a.jpg`), relative);
});

test("non-chat URLs are not cacheable", () => {
  assert.equal(chatMediaCacheKey("https://media.gulii.uz/product-images/a.webp"), "");
  assert.equal(chatMediaCacheKey("data:image/png;base64,AAAA"), "");
  assert.equal(chatMediaCacheKey("blob:https://x/abc"), "");
  assert.equal(chatMediaCacheKey(undefined), "");
});

test("receipt key changes when the receipt path changes", () => {
  const a = receiptCacheKey("order-1", "receipts/order-1/1.jpg");
  const b = receiptCacheKey("order-1", "receipts/order-1/2.jpg");
  assert.notEqual(a, b);
  assert.equal(receiptCacheKey("order-1", ""), "");
  assert.equal(receiptCacheKey("", "receipts/x.jpg"), "");
});

test("only images and PDF are cacheable", () => {
  assert.equal(isCacheableAdminMime("image/jpeg"), true);
  assert.equal(isCacheableAdminMime("image/webp; charset=binary"), true);
  assert.equal(isCacheableAdminMime("application/pdf"), true);
  assert.equal(isCacheableAdminMime("text/html"), false);
  assert.equal(isCacheableAdminMime("video/mp4"), false);
  assert.equal(isCacheableAdminMime("image/svg+xml"), false);
  assert.equal(isCacheableAdminMime(""), false);
});

test("eviction removes expired entries first", () => {
  const now = 1_000_000_000_000;
  const index = {
    fresh: { at: now - 1000, used: now - 1000, size: 10 },
    old: { at: now - ADMIN_MEDIA_LIMITS.ttlMs - 1, used: now, size: 10 },
  };
  assert.deepEqual(planAdminMediaEviction(index, now), ["old"]);
});

test("eviction drops least recently used entries when over the byte limit", () => {
  const now = 1_000_000_000_000;
  const limits = { maxBytes: 100, maxEntries: 50, ttlMs: ADMIN_MEDIA_LIMITS.ttlMs };
  const index = {
    a: { at: now, used: now - 300, size: 60 },
    b: { at: now, used: now - 200, size: 60 },
    c: { at: now, used: now - 100, size: 60 },
  };
  assert.deepEqual(planAdminMediaEviction(index, now, limits), ["a", "b"]);
});

test("eviction enforces the entry limit and keeps everything under the limits", () => {
  const now = 1_000_000_000_000;
  const limits = { maxBytes: 1_000_000, maxEntries: 2, ttlMs: ADMIN_MEDIA_LIMITS.ttlMs };
  const index = {
    a: { at: now, used: now - 30, size: 1 },
    b: { at: now, used: now - 20, size: 1 },
    c: { at: now, used: now - 10, size: 1 },
  };
  assert.deepEqual(planAdminMediaEviction(index, now, limits), ["a"]);
  assert.deepEqual(planAdminMediaEviction({ a: index.a }, now, limits), []);
});
