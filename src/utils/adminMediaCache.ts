// Persistent, admin-only cache for PRIVATE media: chat attachments and payment receipts.
//
// Public R2 media (product images, reels, video ads) is uploaded with
// "public, max-age=31536000, immutable" and is already cached by the browser HTTP cache.
// Private media is stored as "private, no-store": every view costs an API call (+ a signed
// URL) and a fresh R2 download. A private object is immutable per key (a replaced receipt or
// a new chat message always gets a new path/token), so its bytes are stored once in Cache
// Storage and reused until that key changes. A changed key is a cache miss, so there is no
// stale data and nothing to invalidate by hand.

export const ADMIN_MEDIA_CACHE_NAME = "guli-admin-media-v1";
const INDEX_STORAGE_KEY = "guli_admin_media_cache_index_v1";
const ADMIN_TOKEN_KEY = "guli_admin_token";
const CACHE_ORIGIN = "https://guli-admin-media.invalid/";
const TOUCH_THROTTLE_MS = 5 * 60_000;
const MAX_NETWORK_FAILURES = 4;

export type AdminMediaIndexEntry = { at: number; used: number; size: number };
export type AdminMediaIndex = Record<string, AdminMediaIndexEntry>;
export type AdminMediaLimits = { maxBytes: number; maxEntries: number; ttlMs: number };
export type AdminMediaHit = { url: string; type: string };

export const ADMIN_MEDIA_LIMITS: AdminMediaLimits = {
  maxBytes: 150 * 1024 * 1024,
  maxEntries: 500,
  ttlMs: 30 * 24 * 60 * 60 * 1000,
};
export const ADMIN_MEDIA_MAX_ITEM_BYTES = 12 * 1024 * 1024;

/** Stable key for a chat attachment URL (/api/chat/media-file/<signed token>); "" if not cacheable. */
export function chatMediaCacheKey(rawUrl: unknown): string {
  const s = String(rawUrl ?? "").trim();
  const m = s.match(/\/api\/chat\/media-file\/([A-Za-z0-9_.-]+)(?:[?#].*)?$/);
  return m ? `chat:${m[1]}` : "";
}

/** Stable key for a payment receipt. The storage path changes when a receipt is replaced. */
export function receiptCacheKey(orderId: unknown, receiptPath: unknown): string {
  const id = String(orderId ?? "").trim();
  const path = String(receiptPath ?? "").trim();
  return id && path ? `receipt:${id}:${path}` : "";
}

/** Only images and PDFs are stored; anything else (HTML error pages, video, audio) is never cached. */
export function isCacheableAdminMime(type: unknown): boolean {
  const base = String(type ?? "").toLowerCase().split(";")[0].trim();
  return /^image\/(jpeg|png|webp|gif)$/.test(base) || base === "application/pdf";
}

/** Keys to delete: expired entries first, then least-recently-used until the limits hold. */
export function planAdminMediaEviction(
  index: AdminMediaIndex,
  now: number,
  limits: AdminMediaLimits = ADMIN_MEDIA_LIMITS,
): string[] {
  const remove: string[] = [];
  const alive: Array<[string, AdminMediaIndexEntry]> = [];
  for (const [key, entry] of Object.entries(index)) {
    if (!entry || !Number.isFinite(entry.at) || now - entry.at > limits.ttlMs) remove.push(key);
    else alive.push([key, entry]);
  }
  alive.sort((a, b) => a[1].used - b[1].used);
  let bytes = alive.reduce((sum, [, entry]) => sum + (Number(entry.size) || 0), 0);
  let count = alive.length;
  for (const [key, entry] of alive) {
    if (bytes <= limits.maxBytes && count <= limits.maxEntries) break;
    remove.push(key);
    bytes -= Number(entry.size) || 0;
    count -= 1;
  }
  return remove;
}

export function isAdminMediaContext(): boolean {
  return typeof window !== "undefined" && window.location.pathname.replace(/\/$/, "") === "/admin";
}

function cacheAvailable(): boolean {
  return typeof window !== "undefined" && typeof caches !== "undefined";
}

function requestFor(key: string): Request {
  return new Request(`${CACHE_ORIGIN}${encodeURIComponent(key)}`);
}

function readIndex(): AdminMediaIndex {
  try {
    const parsed = JSON.parse(localStorage.getItem(INDEX_STORAGE_KEY) || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as AdminMediaIndex) : {};
  } catch {
    return {};
  }
}

function writeIndex(index: AdminMediaIndex): void {
  try {
    localStorage.setItem(INDEX_STORAGE_KEY, JSON.stringify(index));
  } catch {
    // Index is best-effort; a missing entry only means one extra download.
  }
}

const memoryHits = new Map<string, AdminMediaHit>();
const inFlight = new Map<string, Promise<AdminMediaHit | null>>();
const failedKeys = new Set<string>();
let networkFailures = 0;
// Invalidates downloads that are still in flight when an admin logs out.
let cacheEpoch = 0;

function touch(key: string): void {
  const index = readIndex();
  const entry = index[key];
  const now = Date.now();
  if (!entry || now - entry.used < TOUCH_THROTTLE_MS) return;
  index[key] = { ...entry, used: now };
  writeIndex(index);
}

/** Synchronous lookup of an object URL that is already loaded in memory. Never touches storage or network. */
export function peekCachedAdminMedia(key: string): AdminMediaHit | null {
  return key ? memoryHits.get(key) || null : null;
}

/**
 * Loads many cached entries into memory with ONE index read and ONE cache open, so a long list
 * (e.g. 500 orders) can show cached receipts synchronously through peekCachedAdminMedia.
 */
export async function hydrateCachedAdminMedia(keys: string[]): Promise<void> {
  if (!cacheAvailable()) return;
  try {
    const index = readIndex();
    const now = Date.now();
    const wanted = Array.from(new Set(keys)).filter((key) => {
      const entry = key ? index[key] : undefined;
      return Boolean(entry) && !memoryHits.has(key) && now - (entry as AdminMediaIndexEntry).at <= ADMIN_MEDIA_LIMITS.ttlMs;
    });
    if (!wanted.length) return;
    const cache = await caches.open(ADMIN_MEDIA_CACHE_NAME);
    await Promise.all(
      wanted.map(async (key) => {
        const response = await cache.match(requestFor(key));
        if (!response) return;
        const blob = await response.blob();
        if (memoryHits.has(key)) return;
        memoryHits.set(key, {
          url: URL.createObjectURL(blob),
          type: blob.type || response.headers.get("Content-Type") || "",
        });
      }),
    );
  } catch {
    // A failed hydrate only means those items are fetched normally.
  }
}

/** Returns the cached object URL for a key, or null. Never touches the network. */
export async function getCachedAdminMedia(key: string): Promise<AdminMediaHit | null> {
  if (!key || !cacheAvailable()) return null;
  const inMemory = memoryHits.get(key);
  if (inMemory) {
    touch(key);
    return inMemory;
  }
  try {
    const index = readIndex();
    const entry = index[key];
    if (!entry || Date.now() - entry.at > ADMIN_MEDIA_LIMITS.ttlMs) return null;
    const cache = await caches.open(ADMIN_MEDIA_CACHE_NAME);
    const response = await cache.match(requestFor(key));
    if (!response) {
      delete index[key];
      writeIndex(index);
      return null;
    }
    const blob = await response.blob();
    const hit: AdminMediaHit = {
      url: URL.createObjectURL(blob),
      type: blob.type || response.headers.get("Content-Type") || "",
    };
    memoryHits.set(key, hit);
    touch(key);
    return hit;
  } catch {
    return null;
  }
}

/** Downloads once and stores the bytes. Returns null (caller falls back to the direct URL) on any failure. */
export async function fetchAndCacheAdminMedia(
  key: string,
  fetchUrl: string,
  init?: RequestInit,
): Promise<AdminMediaHit | null> {
  if (!key || !fetchUrl || !cacheAvailable()) return null;
  if (failedKeys.has(key) || networkFailures >= MAX_NETWORK_FAILURES) return null;
  const pending = inFlight.get(key);
  if (pending) return pending;

  const requestEpoch = cacheEpoch;
  let requestTask: Promise<AdminMediaHit | null> | null = null;
  const run = async (): Promise<AdminMediaHit | null> => {
    try {
      let response: Response;
      try {
        response = await fetch(fetchUrl, init);
      } catch {
        // Network/CORS failure (e.g. the redirect target does not allow this origin).
        networkFailures += 1;
        failedKeys.add(key);
        return null;
      }
      if (!response.ok) {
        failedKeys.add(key);
        return null;
      }
      const declared = Number(response.headers.get("content-length") || 0);
      if (declared > ADMIN_MEDIA_MAX_ITEM_BYTES) {
        failedKeys.add(key);
        return null;
      }
      const blob = await response.blob();
      const type = blob.type || response.headers.get("content-type") || "";
      if (!blob.size || blob.size > ADMIN_MEDIA_MAX_ITEM_BYTES || !isCacheableAdminMime(type)) {
        failedKeys.add(key);
        return null;
      }
      networkFailures = 0;
      if (requestEpoch !== cacheEpoch) return null;

      const cache = await caches.open(ADMIN_MEDIA_CACHE_NAME);
      await cache.put(requestFor(key), new Response(blob, { status: 200, headers: { "Content-Type": type } }));
      // Logout may happen while Cache Storage is writing. Do not let the old session
      // repopulate private media after clearAdminMediaCache() has completed.
      if (requestEpoch !== cacheEpoch) {
        await cache.delete(requestFor(key));
        return null;
      }
      const now = Date.now();
      const index = readIndex();
      index[key] = { at: now, used: now, size: blob.size };
      for (const stale of planAdminMediaEviction(index, now)) {
        delete index[stale];
        const staleHit = memoryHits.get(stale);
        if (staleHit) URL.revokeObjectURL(staleHit.url);
        memoryHits.delete(stale);
        await cache.delete(requestFor(stale));
      }
      writeIndex(index);

      const hit: AdminMediaHit = { url: URL.createObjectURL(blob), type };
      memoryHits.set(key, hit);
      return hit;
    } catch {
      return null;
    } finally {
      if (requestTask && inFlight.get(key) === requestTask) inFlight.delete(key);
    }
  };
  requestTask = run();

  inFlight.set(key, requestTask);
  return requestTask;
}

/** Cache first; downloads only on a miss. */
export async function loadAdminMedia(key: string, fetchUrl: string, init?: RequestInit): Promise<AdminMediaHit | null> {
  return (await getCachedAdminMedia(key)) || fetchAndCacheAdminMedia(key, fetchUrl, init);
}

export async function clearAdminMediaCache(): Promise<void> {
  cacheEpoch += 1;
  inFlight.clear();
  memoryHits.forEach((hit) => {
    try {
      URL.revokeObjectURL(hit.url);
    } catch {
      // ignore
    }
  });
  memoryHits.clear();
  failedKeys.clear();
  try {
    localStorage.removeItem(INDEX_STORAGE_KEY);
  } catch {
    // ignore
  }
  if (cacheAvailable()) {
    try {
      await caches.delete(ADMIN_MEDIA_CACHE_NAME);
    } catch {
      // ignore
    }
  }
}

// Private customer media must not outlive an admin session that ended on purpose or by a 401.
// Both logout paths call sessionStorage.removeItem("guli_admin_token"), so the cache is cleared there.
// Closing the tab does not call removeItem, so the cache survives to the next login.
function installLogoutHook(): void {
  if (typeof window === "undefined" || typeof Storage === "undefined") return;
  const marker = "__guliAdminMediaLogoutHook";
  if ((window as unknown as Record<string, unknown>)[marker]) return;
  (window as unknown as Record<string, unknown>)[marker] = true;
  const original = Storage.prototype.removeItem;
  Storage.prototype.removeItem = function (this: Storage, key: string): void {
    try {
      if (key === ADMIN_TOKEN_KEY && this === window.sessionStorage) void clearAdminMediaCache();
    } catch {
      // never block the real removeItem
    }
    original.call(this, key);
  };
}

installLogoutHook();
