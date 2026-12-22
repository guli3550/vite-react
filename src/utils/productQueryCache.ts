// Cache pages for up to a week; catalog-version broadcasts and foreground checks invalidate them immediately when products change.
export const PRODUCT_QUERY_CACHE_TTL_MS = 7 * 24 * 60 * 60_000;
const MAX_CACHE_ENTRIES = 32;
const PERSISTED_CACHE_KEY = "guli_product_query_cache_v1";

export interface ProductQueryPayload<T = unknown> {
  rows: T[];
  hasMore: boolean;
}

interface CacheEntry<T = unknown> {
  payload: ProductQueryPayload<T>;
  cachedAt: number;
}

const queryCache = new Map<string, CacheEntry<unknown>>();
const inFlightQueries = new Map<string, Promise<ProductQueryPayload<unknown>>>();
let persistedCacheLoaded = false;

function loadPersistedCache(): void {
  if (persistedCacheLoaded) return;
  persistedCacheLoaded = true;
  try {
    if (typeof localStorage === "undefined") return;
    const raw = localStorage.getItem(PERSISTED_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, CacheEntry<unknown>>;
    const entries = Object.entries(parsed)
      .filter(([, entry]) => entry?.payload && Array.isArray(entry.payload.rows))
      .sort((a, b) => a[1].cachedAt - b[1].cachedAt)
      .slice(-MAX_CACHE_ENTRIES);
    for (const [key, entry] of entries) queryCache.set(key, entry);
  } catch {
    // A corrupt or unavailable device cache falls back to network loading.
  }
}

function persistCache(): void {
  try {
    if (typeof localStorage === "undefined") return;
    const entries = Array.from(queryCache.entries()).slice(-MAX_CACHE_ENTRIES);
    localStorage.setItem(PERSISTED_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Storage quota/private-mode errors must never block the product catalog.
  }
}

export function buildProductQueryKey(params: {
  category?: string;
  search?: string;
  limit: number;
  offset: number;
  featured?: boolean;
}): string {
  const cat = (params.category || "Barchasi").trim() || "Barchasi";
  const q = (params.search || "").trim().toLowerCase();
  const featured = params.featured ? "|featured" : "";
  return `${cat}|${q}|${params.limit}|${params.offset}${featured}`;
}

export function getCachedProductQuery<T>(
  key: string,
  now = Date.now(),
  ttlMs = PRODUCT_QUERY_CACHE_TTL_MS,
): ProductQueryPayload<T> | null {
  loadPersistedCache();
  const entry = queryCache.get(key);
  if (!entry) return null;
  if (now - entry.cachedAt >= ttlMs) {
    queryCache.delete(key);
    persistCache();
    return null;
  }
  // Refresh LRU order when a cached page is used.
  queryCache.delete(key);
  queryCache.set(key, entry);
  return entry.payload as ProductQueryPayload<T>;
}

export function setCachedProductQuery<T>(
  key: string,
  payload: ProductQueryPayload<T>,
  now = Date.now(),
): void {
  loadPersistedCache();
  if (queryCache.has(key)) queryCache.delete(key);
  queryCache.set(key, { payload: payload as ProductQueryPayload<unknown>, cachedAt: now });
  while (queryCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = queryCache.keys().next().value;
    if (oldestKey === undefined) break;
    queryCache.delete(oldestKey);
  }
  persistCache();
}

export function invalidateProductQueryCache(): void {
  persistedCacheLoaded = true;
  queryCache.clear();
  try {
    if (typeof localStorage !== "undefined") localStorage.removeItem(PERSISTED_CACHE_KEY);
  } catch {}
}

export async function runDeduplicatedProductQuery<T>(
  key: string,
  fetcher: () => Promise<ProductQueryPayload<T>>,
  options?: { forceRefresh?: boolean; now?: number; ttlMs?: number },
): Promise<ProductQueryPayload<T>> {
  const forceRefresh = Boolean(options?.forceRefresh);
  const now = options?.now ?? Date.now();
  const ttlMs = options?.ttlMs ?? PRODUCT_QUERY_CACHE_TTL_MS;

  if (!forceRefresh) {
    const cached = getCachedProductQuery<T>(key, now, ttlMs);
    if (cached) return cached;
  }

  const existingInFlight = inFlightQueries.get(key);
  if (existingInFlight && !forceRefresh) {
    return existingInFlight as Promise<ProductQueryPayload<T>>;
  }

  const promise = fetcher()
    .then((payload) => {
      setCachedProductQuery(key, payload, Date.now());
      return payload;
    })
    .finally(() => {
      if (inFlightQueries.get(key) === promise) inFlightQueries.delete(key);
    });

  inFlightQueries.set(key, promise as Promise<ProductQueryPayload<unknown>>);
  return promise;
}
