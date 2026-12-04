import { buildApiUrl } from "../lib/apiOrigin";

export type AdminWebPushStatus = {
  supported: boolean;
  permission: NotificationPermission | "unsupported";
  subscribed: boolean;
  devices: number;
};

function adminHeaders(token: string, json = false): HeadersInit {
  return {
    ...(json ? { "Content-Type": "application/json" } : {}),
    Authorization: `Bearer ${token}`,
  };
}

function decodeVapidKey(value: string): Uint8Array {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const raw = atob((value + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

export function isAdminWebPushSupported(): boolean {
  return typeof window !== "undefined" &&
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    window.isSecureContext;
}

async function adminApi<T>(path: string, token: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(adminHeaders(token, Boolean(init.body)));
  new Headers(init.headers || {}).forEach((value, key) => headers.set(key, value));
  const response = await fetch(buildApiUrl(path), {
    ...init,
    headers,
    cache: "no-store",
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.success) {
    throw new Error(result?.message || `Server xatosi (${response.status})`);
  }
  return result as T;
}

export async function getAdminWebPushStatus(token: string): Promise<AdminWebPushStatus> {
  if (!isAdminWebPushSupported()) {
    return { supported: false, permission: "unsupported", subscribed: false, devices: 0 };
  }
  const result = await adminApi<{ success: boolean; data: { devices: number; subscribed: boolean } }>(
    "/api/admin/web-push/status", token
  );
  const registration = await navigator.serviceWorker.getRegistration("/admin/");
  const subscription = await registration?.pushManager.getSubscription();
  return {
    supported: true,
    permission: Notification.permission,
    subscribed: Boolean(result.data?.subscribed && subscription),
    devices: Number(result.data?.devices || 0),
  };
}

export async function enableAdminWebPush(token: string): Promise<void> {
  if (!isAdminWebPushSupported()) {
    throw new Error("Bu brauzerda Web Push qo‘llab-quvvatlanmaydi.");
  }
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error(permission === "denied"
      ? "Bildirishnomalar brauzer sozlamalarida bloklangan."
      : "Bildirishnomalarga ruxsat berilmadi.");
  }
  const keyResult = await adminApi<{ success: boolean; data: { publicKey: string } }>(
    "/api/web-push/vapid-public-key", token
  );
  if (!keyResult.data?.publicKey) throw new Error("VAPID public key topilmadi.");
  const registration = await navigator.serviceWorker.register("/admin-sw.js", { scope: "/admin/" });
  const worker = registration.installing || registration.waiting || registration.active;
  if (worker && worker.state !== "activated") {
    await new Promise<void>((resolve, reject) => {
      worker.addEventListener("statechange", () => {
        if (worker.state === "activated") resolve();
        else if (worker.state === "redundant") reject(new Error("Admin service worker ishga tushmadi."));
      });
    });
  }
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: decodeVapidKey(keyResult.data.publicKey) as BufferSource,
    });
  }
  await adminApi("/api/admin/web-push/subscribe", token, {
    method: "POST",
    body: JSON.stringify({ subscription: subscription.toJSON() }),
  });
}

export async function disableAdminWebPush(token: string): Promise<void> {
  const registration = await navigator.serviceWorker.getRegistration("/");
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;
  // Remove only the admin recipient mapping. Keep the browser PushSubscription
  // alive because this same device may also be subscribed to customer alerts.
  await adminApi("/api/admin/web-push/subscribe", token, {
    method: "DELETE",
    body: JSON.stringify({ endpoint: subscription.endpoint }),
  });
  await subscription.unsubscribe();
}

export async function sendAdminWebPushTest(token: string): Promise<void> {
  await adminApi("/api/admin/web-push/test", token, { method: "POST", body: "{}" });
}
