/* GULI MARKET admin-only Web Push worker.
 * Its /admin scope is isolated from the storefront's root-scope service worker.
 */
self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : "" };
  }
  const title = String(payload.title || "GULI MARKET — admin xabari");
  const options = {
    body: String(payload.body || "Yangi bildirishnoma"),
    icon: "/guli-logo.png",
    badge: "/guli-logo.png",
    tag: String(payload.tag || "guli-admin-notification"),
    renotify: true,
    data: { url: String(payload.url || "/admin") },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(String(event.notification.data?.url || "/admin"), self.location.origin);
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin === self.location.origin) {
        await client.navigate(target.href);
        return client.focus();
      }
    }
    return self.clients.openWindow(target.href);
  })());
});
