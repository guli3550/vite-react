export const PRODUCT_QUERY_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 12;
const STORAGE_KEY = "guli_product_query_cache_v2";

export interface ProductQueryPayload<T = unknown> {
  rows: T[];
  hasMore: boolean;
}

interface CacheEntry<T = unknown> {
  payload: ProductQueryPayload<T>;
  cachedAt: number;
}

type CacheStore = Record<string, CacheEntry<unknown>>;

const queryCache = new Map<string, CacheEntry<unknown>>();
const inFlightQueries = new Map<string, Promise<ProductQueryPayload<unknown>>>();

function readPersistentCache(): CacheStore {
  try {
    if (typeof window === "undefined") return {};
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as CacheStore : {};
  } catch {
    return {};
  }
}

function writePersistentCache(store: CacheStore): void {
  try {
    if (typeof window !== "undefined") window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Storage may be disabled or full. The in-memory cache remains available.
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
  let entry = queryCache.get(key);
  if (!entry) {
    entry = readPersistentCache()[key];
    if (entry) queryCache.set(key, entry);
  }
  if (!entry || !entry.payload || !Array.isArray(entry.payload.rows)) return null;
  if (now - entry.cachedAt >= ttlMs || entry.cachedAt > now + 60_000) {
    queryCache.delete(key);
    const store = readPersistentCache();
    delete store[key];
    writePersistentCache(store);
    return null;
  }
  return entry.payload as ProductQueryPayload<T>;
}

export function setCachedProductQuery<T>(
  key: string,
  payload: ProductQueryPayload<T>,
  now = Date.now(),
): void {
  if (!payload || !Array.isArray(payload.rows)) return;
  const entry: CacheEntry<unknown> = { payload: payload as ProductQueryPayload<unknown>, cachedAt: now };
  if (queryCache.has(key)) queryCache.delete(key);
  queryCache.set(key, entry);
  while (queryCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = queryCache.keys().next().value;
    if (oldestKey === undefined) break;
    queryCache.delete(oldestKey);
  }
  const store = readPersistentCache();
  store[key] = entry;
  const entries = Object.entries(store)
    .filter(([, value]) => value && Number.isFinite(value.cachedAt) && now - value.cachedAt < PRODUCT_QUERY_CACHE_TTL_MS)
    .sort((a, b) => b[1].cachedAt - a[1].cachedAt)
    .slice(0, MAX_CACHE_ENTRIES);
  writePersistentCache(Object.fromEntries(entries));
}

export function invalidateProductQueryCache(): void {
  queryCache.clear();
  try {
    if (typeof window !== "undefined") window.localStorage.removeItem(STORAGE_KEY);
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
  if (existingInFlight && !forceRefresh) return existingInFlight as Promise<ProductQueryPayload<T>>;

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
