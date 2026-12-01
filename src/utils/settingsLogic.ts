import type { Language } from "./translations";

export interface StorageLike {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  removeItem(key: string): void;
}

export interface StorageUsageStats {
  totalBytes: number;
  cacheBytes: number;
  preservedBytes: number;
  cacheKeyCount: number;
  totalLabel: string;
  cacheLabel: string;
}

export interface BraSizeRecommendation {
  size: string;
  band: number;
  cup: string;
  inChart: boolean;
}

export interface ApparelSizeRecommendation {
  intl: "XS" | "S" | "M" | "L" | "XL";
  uz: string;
  waistRange: string;
  hipsRange: string;
}

const EXACT_PRESERVED_KEYS = new Set([
  "guli_access_token",
  "guli_refresh_token",
  "guli_auth_user",
  "guli_supabase_auth_token",
  "guli_guest_token",
  "guli_guest_id",
  "guli_linked_telegram_id",
  "guli_linked_telegram_token",
  "guli_theme",
  "guli_lang",
  "guli_currency",
  "guli_first_name",
  "guli_last_name",
  "guli_phone",
  "guli_customer_phone",
  "guli_last_order_phone",
  "guli_birth_date",
  "guli_address",
  "guli_bts_branch",
  "cart",
  "wishlist",
  "guli_added_promos",
  "guli_deleted_promos",
  "guli_promo_manual_add_migration_v1",
  "guli_social_links",
  "guli_custom_logo",
  "guli_admin_settings",
  "guli_admin_token",
  "guli_callcenter_phone",
  "guli_support_card_number",
  "guli_support_card_holder",
  "guli_payment_card_number",
  "guli_payment_card_holder",
]);

const PRESERVED_PREFIXES = [
  "guli_theme_",
  "guli_lang_",
  "guli_currency_",
  "guli_haptics_",
  "guli_density_",
  "guli_order_alerts_",
  "guli_promo_alerts_",
  "guli_name_",
  "guli_phone_",
  "guli_dob_",
  "guli_avatar_",
  "guli_saved_addresses",
  "guli_my_order_numbers",
  "guli_chat_guest_",
  "guli_chat_linked_",
  "guli_admin_",
];

const EXPLICIT_CACHE_KEYS = new Set([
  "orders",
  "guli_orders",
  "guli_demo_reels_v2",
  "guli_public_reels_cache",
  "guli_banner_fetch_cache",
  "guli_verified_banners",
  "guli_dismissed_notifs",
  "guli_order_states",
  "guli_order_notifications",
  "guli_chat_unread_count",
  "guli_chat_meta",
  "guli_chat_messages",
  "guli_chat_outbox",
  "guli_reels_prewarm_off",
]);

const CACHE_PREFIXES = [
  "guli_banner_",
  "guli_verified_banner",
  "guli_reels_",
  "guli_public_reels",
  "guli_demo_reels",
  "guli_chat_media_",
  "guli_chat_local",
  "guli_chat_meta",
  "guli_order_states_",
  "guli_order_notifications_",
  "guli_dismissed_notifs",
  "guli_search_",
  "guli_cache_",
  "guli_tmp_",
];

export function isPreservedStorageKey(key: string): boolean {
  if (!key) return false;
  if (EXACT_PRESERVED_KEYS.has(key)) return true;
  return PRESERVED_PREFIXES.some((prefix) => key.startsWith(prefix));
}

export function isClearableCacheKey(key: string): boolean {
  if (!key || isPreservedStorageKey(key)) return false;
  if (EXPLICIT_CACHE_KEYS.has(key)) return true;
  if (CACHE_PREFIXES.some((prefix) => key.startsWith(prefix))) return true;
  return key.includes("_cache") || key.endsWith("_tmp");
}

export function formatKilobytes(bytes: number): string {
  const safe = Math.max(0, Number(bytes) || 0);
  if (safe === 0) return "0.0 KB";
  const kb = safe / 1024;
  if (kb < 0.1) return "0.1 KB";
  return `${kb.toFixed(1)} KB`;
}

export function measureStorageUsage(storage?: StorageLike | null): StorageUsageStats {
  if (!storage) {
    return {
      totalBytes: 0,
      cacheBytes: 0,
      preservedBytes: 0,
      cacheKeyCount: 0,
      totalLabel: "0.0 KB",
      cacheLabel: "0.0 KB",
    };
  }

  let totalBytes = 0;
  let cacheBytes = 0;
  let cacheKeyCount = 0;

  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key) continue;
    const val = storage.getItem(key) || "";
    const byteSize = (key.length + val.length) * 2;
    totalBytes += byteSize;
    if (isClearableCacheKey(key)) {
      cacheBytes += byteSize;
      cacheKeyCount += 1;
    }
  }

  const preservedBytes = Math.max(0, totalBytes - cacheBytes);
  return {
    totalBytes,
    cacheBytes,
    preservedBytes,
    cacheKeyCount,
    totalLabel: formatKilobytes(totalBytes),
    cacheLabel: formatKilobytes(cacheBytes),
  };
}

export function clearTemporaryCache(storage?: StorageLike | null): {
  removedKeys: string[];
  freedBytes: number;
} {
  if (!storage) return { removedKeys: [], freedBytes: 0 };

  const keysToRemove: string[] = [];
  let freedBytes = 0;

  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key) continue;
    if (isClearableCacheKey(key)) {
      const val = storage.getItem(key) || "";
      freedBytes += (key.length + val.length) * 2;
      keysToRemove.push(key);
    }
  }

  for (const key of keysToRemove) {
    storage.removeItem(key);
  }

  return { removedKeys: keysToRemove, freedBytes };
}

export const BRA_SIZE_CHART: Array<{
  size: string;
  underbust: string;
  bust: string;
  band: number;
  cup: string;
}> = [
  { size: "70B", underbust: "68–72", bust: "84–86", band: 70, cup: "B" },
  { size: "75B", underbust: "73–77", bust: "89–91", band: 75, cup: "B" },
  { size: "75C", underbust: "73–77", bust: "91–93", band: 75, cup: "C" },
  { size: "80B", underbust: "78–82", bust: "94–96", band: 80, cup: "B" },
  { size: "80C", underbust: "78–82", bust: "96–98", band: 80, cup: "C" },
  { size: "85B", underbust: "83–87", bust: "99–101", band: 85, cup: "B" },
  { size: "85C", underbust: "83–87", bust: "101–103", band: 85, cup: "C" },
];

export const APPAREL_SIZE_CHART: Array<{
  intl: "XS" | "S" | "M" | "L" | "XL";
  uz: string;
  waist: string;
  hips: string;
  waistMax: number;
  hipsMax: number;
}> = [
  { intl: "XS", uz: "40–42", waist: "60–65", hips: "86–90", waistMax: 65, hipsMax: 90 },
  { intl: "S", uz: "42–44", waist: "66–70", hips: "91–95", waistMax: 70, hipsMax: 95 },
  { intl: "M", uz: "44–46", waist: "71–75", hips: "96–100", waistMax: 75, hipsMax: 100 },
  { intl: "L", uz: "46–48", waist: "76–81", hips: "101–106", waistMax: 81, hipsMax: 106 },
  { intl: "XL", uz: "48–50", waist: "82–88", hips: "107–112", waistMax: 88, hipsMax: 112 },
];

export function recommendBraSize(
  underbustCm: number,
  bustCm: number
): BraSizeRecommendation | null {
  const ub = Number(underbustCm);
  const bust = Number(bustCm);
  if (!Number.isFinite(ub) || !Number.isFinite(bust) || ub < 60 || ub > 105 || bust <= ub) {
    return null;
  }

  let band = 75;
  if (ub <= 72) band = 70;
  else if (ub <= 77) band = 75;
  else if (ub <= 82) band = 80;
  else if (ub <= 87) band = 85;
  else band = 90;

  const diff = bust - ub;
  let cup = "B";
  if (diff < 13) cup = "A";
  else if (diff < 15.5) cup = "B";
  else if (diff < 18) cup = "C";
  else cup = "D";

  const size = `${band}${cup}`;
  const inChart = BRA_SIZE_CHART.some((row) => row.size === size);
  return { size, band, cup, inChart };
}

export function recommendApparelSize(
  waistCm: number,
  hipsCm: number
): ApparelSizeRecommendation | null {
  const w = Number(waistCm);
  const h = Number(hipsCm);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w < 50 || w > 120 || h < 70 || h > 140) {
    return null;
  }

  const found =
    APPAREL_SIZE_CHART.find((row) => w <= row.waistMax && h <= row.hipsMax) ||
    APPAREL_SIZE_CHART.find((row) => h <= row.hipsMax) ||
    APPAREL_SIZE_CHART[APPAREL_SIZE_CHART.length - 1];

  return {
    intl: found.intl,
    uz: found.uz,
    waistRange: found.waist,
    hipsRange: found.hips,
  };
}

export function toSafeExternalHref(url: string): string {
  const trimmed = String(url || "").trim();
  if (!trimmed) return "#";
  if (
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("tel:")
  ) {
    return trimmed;
  }
  return "#";
}

export function extractSocialHandle(url: string, fallback: string): string {
  const safe = toSafeExternalHref(url);
  if (safe === "#") return fallback;
  try {
    const parsed = new URL(safe);
    const segment = parsed.pathname.split("/").filter(Boolean)[0] || "";
    if (!segment) return fallback;
    const clean = segment.replace(/^@+/, "");
    return clean ? `@${clean}` : fallback;
  } catch {
    return fallback;
  }
}

export function getSharePayload(language: Language): {
  title: string;
  text: string;
  url: string;
  copiedToast: string;
} {
  const url = "https://t.me/guli3550bot";
  if (language === "ru") {
    return {
      title: "GULI Market — Премиум белье",
      text: "GULI Market — изящное женское белье, пижамы и быстрая конфиденциальная доставка по Узбекистану.",
      url,
      copiedToast: "✓ Ссылка скопирована",
    };
  }
  if (language === "en") {
    return {
      title: "GULI Market — Lingerie Boutique",
      text: "GULI Market — curated lingerie, sleepwear, 2% cashback, and discreet delivery across Uzbekistan.",
      url,
      copiedToast: "✓ Link copied",
    };
  }
  return {
    title: "GULI Market — Ayollar butigi",
    text: "GULI Market — nafis ichki kiyimlar, pijamalar, 2% keshbek va maxfiy yetkazib berish xizmati.",
    url,
    copiedToast: "✓ Havola nusxalandi",
  };
}
