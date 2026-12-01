import type { Language } from "./translations";

export interface ProfileOrderLike {
  status?: string | null;
  total?: number | string | null;
  cashback_used?: number | string | null;
}

export interface OrderSummaryMetrics {
  totalOrders: number;
  pendingCount: number;
  awaitingCount: number;
  assemblingCount: number;
  onTheWayCount: number;
  deliveredCount: number;
  cancelledCount: number;
  realTotalSpent: number;
  realCashbackEarned: number;
  usedCashback: number;
  cashbackBalance: number;
  isVip: boolean;
  vipProgressPercent: number;
  remainingForVip: number;
}

export const VIP_THRESHOLD_UZS = 2_000_000;
export const REAL_CASHBACK_RATE = 0.02;
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

const R2_AVATAR_PATTERN = /^https:\/\/(?:media\.gulii\.uz|pub-[a-z0-9-]+\.r2\.dev)\/avatars\//i;
const DATA_IMAGE_PATTERN = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

export function normalizeOrderStatus(status?: string | null): string {
  return String(status || "")
    .trim()
    .replace(/[\u2018\u2019\u02BC`]/g, "'")
    .toLowerCase();
}

const DELIVERED_STATUSES = new Set(["yetkazildi"]);
const CANCELLED_STATUSES = new Set(["bekor qilindi"]);
const ASSEMBLING_STATUSES = new Set([
  "qabul qilindi",
  "to'lov tasdiqlandi",
  "tayyorlanmoqda",
]);
const ON_THE_WAY_STATUSES = new Set([
  "yo'lda",
  "yetkazilmoqda",
  "qabul qilishga tayyor",
]);

export function calculateOrderSummary(orders: readonly ProfileOrderLike[]): OrderSummaryMetrics {
  const safeOrders = Array.isArray(orders) ? orders : [];

  let awaitingCount = 0;
  let assemblingCount = 0;
  let onTheWayCount = 0;
  let deliveredCount = 0;
  let cancelledCount = 0;
  let realTotalSpent = 0;
  let usedCashback = 0;

  for (const order of safeOrders) {
    const normalized = normalizeOrderStatus(order?.status);
    const totalAmount = Math.max(0, Number(order?.total) || 0);
    const cashbackUsedAmount = Math.max(0, Number(order?.cashback_used) || 0);
    usedCashback += cashbackUsedAmount;

    if (DELIVERED_STATUSES.has(normalized)) {
      deliveredCount += 1;
      realTotalSpent += totalAmount;
    } else if (CANCELLED_STATUSES.has(normalized)) {
      cancelledCount += 1;
    } else if (ON_THE_WAY_STATUSES.has(normalized)) {
      onTheWayCount += 1;
      realTotalSpent += totalAmount;
    } else if (ASSEMBLING_STATUSES.has(normalized)) {
      assemblingCount += 1;
      realTotalSpent += totalAmount;
    } else {
      awaitingCount += 1;
    }
  }

  const pendingCount = awaitingCount + assemblingCount + onTheWayCount;
  const realCashbackEarned = Math.round(realTotalSpent * REAL_CASHBACK_RATE);
  const cashbackBalance = Math.max(0, realCashbackEarned - usedCashback);
  const isVip = realTotalSpent >= VIP_THRESHOLD_UZS;
  const vipProgressPercent = Math.min(
    100,
    Math.round((realTotalSpent / VIP_THRESHOLD_UZS) * 100)
  );
  const remainingForVip = Math.max(0, VIP_THRESHOLD_UZS - realTotalSpent);

  return {
    totalOrders: safeOrders.length,
    pendingCount,
    awaitingCount,
    assemblingCount,
    onTheWayCount,
    deliveredCount,
    cancelledCount,
    realTotalSpent,
    realCashbackEarned,
    usedCashback,
    cashbackBalance,
    isVip,
    vipProgressPercent,
    remainingForVip,
  };
}

export function isSafeAvatarUrl(candidate?: string | null): boolean {
  const raw = String(candidate || "").trim();
  if (!raw) return false;
  return R2_AVATAR_PATTERN.test(raw) || DATA_IMAGE_PATTERN.test(raw);
}

export function isR2AvatarUrl(candidate?: string | null): boolean {
  const raw = String(candidate || "").trim();
  return Boolean(raw) && R2_AVATAR_PATTERN.test(raw);
}

export function validateAvatarFile(
  file: { size: number; type?: string },
  language: Language = "uz"
): string | null {
  if (file.type && !file.type.startsWith("image/")) {
    if (language === "ru") return "Пожалуйста, выберите изображение (JPG, PNG или WebP).";
    if (language === "en") return "Please select an image file (JPG, PNG, or WebP).";
    return "Iltimos, faqat rasm faylini (JPG, PNG yoki WebP) tanlang.";
  }
  if (file.size > MAX_AVATAR_BYTES) {
    if (language === "ru") return "Размер изображения не должен превышать 5 МБ.";
    if (language === "en") return "Image size must not exceed 5 MB.";
    return "Rasm hajmi 5 MB dan oshmasligi kerak.";
  }
  return null;
}

export function countSavedPromos(
  savedRaw: string | null,
  deletedRaw: string | null
): number {
  try {
    const saved = JSON.parse(savedRaw || "[]");
    const deleted = JSON.parse(deletedRaw || "[]");
    if (!Array.isArray(saved)) return 0;
    const deletedSet = new Set(
      Array.isArray(deleted) ? deleted.map((code: unknown) => String(code).toUpperCase()) : []
    );
    const uniqueCodes = new Set<string>();
    for (const promo of saved) {
      const code = String((promo as { code?: unknown })?.code || "").trim().toUpperCase();
      if (code && !deletedSet.has(code)) {
        uniqueCodes.add(code);
      }
    }
    return uniqueCodes.size;
  } catch {
    return 0;
  }
}

export function splitFullName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  return {
    firstName: parts[0] || "",
    lastName: parts.slice(1).join(" "),
  };
}

export function formatUzsPrice(val: number, language: Language = "uz"): string {
  const amount = Number(val || 0).toLocaleString("uz-UZ");
  if (language === "ru") return `${amount} сум`;
  if (language === "en") return `${amount} UZS`;
  return `${amount} so'm`;
}
