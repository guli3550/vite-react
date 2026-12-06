import type { Banner } from "../admin/components/AdminBannersTab";

const STORAGE_KEY = "guli_home_banners_v1";
export const BANNER_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

interface BannerCacheEntry {
  data: Banner[];
  cachedAt: number;
}

export function getCachedBanners(now = Date.now()): Banner[] {
  try {
    if (typeof window === "undefined") return [];
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const entry = JSON.parse(raw) as BannerCacheEntry;
    if (!entry || !Array.isArray(entry.data) || !Number.isFinite(entry.cachedAt)) return [];
    if (now - entry.cachedAt >= BANNER_CACHE_TTL_MS || entry.cachedAt > now + 60_000) {
      window.localStorage.removeItem(STORAGE_KEY);
      return [];
    }
    return entry.data.filter((banner) => banner && banner.active !== false);
  } catch {
    return [];
  }
}

export function setCachedBanners(data: Banner[], now = Date.now()): void {
  try {
    if (typeof window === "undefined" || !Array.isArray(data)) return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
      data: data.filter((banner) => banner && banner.active !== false),
      cachedAt: now,
    } satisfies BannerCacheEntry));
  } catch {
    // Banner images are URLs, so this should remain small; ignore storage quota failures.
  }
}
