const CACHE_NAME = "guli-shell-v1";
// Banner and product pictures are uploaded once under unique file names with a
// one-year cache lifetime, so a cache-first copy can never be stale.
const IMAGE_CACHE = "guli-images-v2";
const IMAGE_CACHE_LIMIT = 120;
// Origins whose CORS fetch failed while a normal fetch worked. The mark expires,
// so a temporary network problem cannot disable caching for long.
const NO_CORS_RETRY_MS = 60 * 1000;
const noCorsUntil = new Map();

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name.indexOf("guli-images-") === 0 && name !== IMAGE_CACHE)
            .map((name) => caches.delete(name))
        )
      )
      .catch(() => {})
      .then(() => self.clients.claim())
  );
});

function isStorageImage(request, url) {
  return (
    request.destination === "image" &&
    (
      (/\.supabase\.(co|in)$/i.test(url.hostname) &&
        url.pathname.indexOf("/storage/v1/object/public/") === 0) ||
      (url.hostname === "media.gulii.uz" &&
        /^\/(product-images|reels-media|video-ads|review-images)\//.test(url.pathname)) ||
      (/\.r2\.dev$/i.test(url.hostname) &&
        /^\/(product-images|reels-media|video-ads|review-images)\//.test(url.pathname))
    )
  );
}

async function trimImageCache(cache) {
  const keys = await cache.keys();
  const extra = keys.length - IMAGE_CACHE_LIMIT;
  for (let i = 0; i < extra; i += 1) {
    await cache.delete(keys[i]);
  }
}

async function cacheFirstImage(event) {
  const request = event.request;
  let cache = null;
  try {
    cache = await caches.open(IMAGE_CACHE);
    const hit = await cache.match(request.url);
    if (hit) return hit;
  } catch {
    // Cache unavailable: continue with the network.
  }

  const origin = new URL(request.url).origin;
  if (!cache || Date.now() < (noCorsUntil.get(origin) || 0)) return fetch(request);

  let response;
  try {
    // A CORS response exposes its status; an opaque one could hide an error.
    response = await fetch(request.url, { mode: "cors", credentials: "omit" });
  } catch {
    // If this also fails (offline), it throws and the origin is not marked.
    const fallback = await fetch(request);
    noCorsUntil.set(origin, Date.now() + NO_CORS_RETRY_MS);
    return fallback;
  }

  if (response.status === 200) {
    // Keep the worker alive until the write finishes, without delaying the image.
    event.waitUntil(
      cache
        .put(request.url, response.clone())
        .then(() => trimImageCache(cache))
        .catch(() => {})
    );
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  if (isStorageImage(request, url)) {
    event.respondWith(cacheFirstImage(event));
    return;
  }

  // Do not intercept API, Telegram, Google, or other cross-origin traffic.
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) {
    return;
  }

  // Network-first navigation keeps the storefront current while satisfying
  // the service-worker requirement used by PWA/TWA installability checks.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(() =>
        caches.match("/").then((cached) => cached || Response.error())
      )
    );
  }
});


/* GULI MARKET Web Push handlers. Existing image caching behavior above is preserved. */
const GULI_PUSH_ICON = "/guli-logo.png";

function parseGuliPushPayload(event) {
  if (!event.data) return {};
  try {
    return event.data.json();
  } catch {
    return { body: event.data.text() };
  }
}

self.addEventListener("push", (event) => {
  const payload = parseGuliPushPayload(event);
  const title = String(payload.title || "GULI MARKET");
  const options = {
    body: String(payload.body || payload.message || "Siz uchun yangi xabar bor"),
    icon: payload.icon || GULI_PUSH_ICON,
    badge: payload.badge || GULI_PUSH_ICON,
    image: payload.image || undefined,
    tag: payload.tag || payload.notificationId || undefined,
    renotify: Boolean(payload.renotify),
    timestamp: Number(payload.timestamp) || Date.now(),
    data: {
      url: payload.url || payload.data?.url || "/",
      notificationId: payload.notificationId || payload.data?.notificationId || null,
      ...(payload.data && typeof payload.data === "object" ? payload.data : {}),
    },
    vibrate: [120, 60, 120],
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  let target;
  try {
    target = new URL(event.notification?.data?.url || "/", self.location.origin);
    if (target.origin !== self.location.origin) target = new URL("/", self.location.origin);
  } catch {
    target = new URL("/", self.location.origin);
  }

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin === self.location.origin) {
        await client.focus();
        if ("navigate" in client && client.url !== target.href) {
          try { await client.navigate(target.href); } catch {}
        }
        return;
      }
    }
    await self.clients.openWindow(target.href);
  })());
});
