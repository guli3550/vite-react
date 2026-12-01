import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateOrderSummary,
  countSavedPromos,
  formatUzsPrice,
  isR2AvatarUrl,
  isSafeAvatarUrl,
  normalizeOrderStatus,
  splitFullName,
  validateAvatarFile,
  VIP_THRESHOLD_UZS,
} from "../src/utils/profileMetrics.ts";

test("normalizeOrderStatus normalizes curly and straight apostrophes case-insensitively", () => {
  assert.equal(normalizeOrderStatus("Yo‘lda"), "yo'lda");
  assert.equal(normalizeOrderStatus("Yo'lda"), "yo'lda");
  assert.equal(normalizeOrderStatus("  To’lov tasdiqlandi  "), "to'lov tasdiqlandi");
});

test("calculateOrderSummary accurately buckets statuses without double-counting", () => {
  const summary = calculateOrderSummary([
    { status: "Kutilmoqda", total: 150_000 },
    { status: "Qabul qilindi", total: 300_000 },
    { status: "To'lov tasdiqlandi", total: 200_000 },
    { status: "Tayyorlanmoqda", total: 100_000 },
    { status: "Yo‘lda", total: 400_000 },
    { status: "Yetkazilmoqda", total: 250_000 },
    { status: "Qabul qilishga tayyor", total: 150_000 },
    { status: "Yetkazildi", total: 1_000_000, cashback_used: 15_000 },
    { status: "Bekor qilindi", total: 900_000 },
  ]);

  assert.equal(summary.totalOrders, 9);
  assert.equal(summary.awaitingCount, 1);
  assert.equal(summary.assemblingCount, 3);
  assert.equal(summary.onTheWayCount, 3);
  assert.equal(summary.pendingCount, 7);
  assert.equal(summary.deliveredCount, 1);
  assert.equal(summary.cancelledCount, 1);

  // Cancelled and awaiting orders must NOT count toward verified spent or cashback
  assert.equal(summary.realTotalSpent, 2_400_000);
  assert.equal(summary.realCashbackEarned, 48_000);
  assert.equal(summary.usedCashback, 15_000);
  assert.equal(summary.cashbackBalance, 33_000);
  assert.equal(summary.isVip, true);
  assert.equal(summary.vipProgressPercent, 100);
  assert.equal(summary.remainingForVip, 0);
});

test("calculateOrderSummary computes sub-VIP progression and clamps cashback floor at zero", () => {
  const summary = calculateOrderSummary([
    { status: "Yetkazildi", total: 500_000, cashback_used: 25_000 },
  ]);

  assert.equal(summary.realTotalSpent, 500_000);
  assert.equal(summary.realCashbackEarned, 10_000);
  assert.equal(summary.cashbackBalance, 0);
  assert.equal(summary.isVip, false);
  assert.equal(summary.vipProgressPercent, 25);
  assert.equal(summary.remainingForVip, VIP_THRESHOLD_UZS - 500_000);
});

test("avatar validation accepts R2 URLs and safe data URIs, rejects unsafe URLs and oversized files", () => {
  assert.equal(isR2AvatarUrl("https://media.gulii.uz/avatars/123.jpg"), true);
  assert.equal(isR2AvatarUrl("https://pub-abc123.r2.dev/avatars/u.png"), true);
  assert.equal(isR2AvatarUrl("data:image/jpeg;base64,AAAA"), false);

  assert.equal(isSafeAvatarUrl("https://media.gulii.uz/avatars/123.jpg"), true);
  assert.equal(isSafeAvatarUrl("data:image/jpeg;base64,AQID"), true);
  assert.equal(isSafeAvatarUrl("javascript:alert(1)"), false);
  assert.equal(isSafeAvatarUrl("https://evil.example/a.jpg"), false);

  assert.equal(validateAvatarFile({ size: 2_000_000, type: "image/jpeg" }, "uz"), null);
  assert.ok(validateAvatarFile({ size: 6 * 1024 * 1024, type: "image/jpeg" }, "uz"));
  assert.ok(validateAvatarFile({ size: 1000, type: "application/pdf" }, "en"));
});

test("countSavedPromos deduplicates case-insensitively and excludes deleted promos", () => {
  const saved = JSON.stringify([
    { code: "guli10" },
    { code: "GULI10" },
    { code: "spring20" },
    { code: "vip50" },
  ]);
  const deleted = JSON.stringify(["VIP50"]);

  assert.equal(countSavedPromos(saved, deleted), 2);
  assert.equal(countSavedPromos("invalid-json", null), 0);
});

test("splitFullName and formatUzsPrice handle multi-word names and languages", () => {
  assert.deepEqual(splitFullName("  Malika   Aliyeva Qizi "), {
    firstName: "Malika",
    lastName: "Aliyeva Qizi",
  });
  assert.match(formatUzsPrice(120000, "uz"), /so'm$/);
  assert.match(formatUzsPrice(120000, "ru"), /сум$/);
  assert.match(formatUzsPrice(120000, "en"), /UZS$/);
});
