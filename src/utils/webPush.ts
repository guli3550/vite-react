import { buildApiUrl } from "../lib/apiOrigin";
import { getChatAuthHeaders } from "./chatSync";

function decodeVapidKey(value: string): Uint8Array {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

export function isWebPushSupported(): boolean {
  return typeof window !== "undefined" &&
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    window.isSecureContext;
}

export async function enableGuliWebPush(): Promise<void> {
  if (!isWebPushSupported()) {
    throw new Error("Bu brauzerda push bildirishnomalari qo‘llab-quvvatlanmaydi.");
  }

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error(permission === "denied"
      ? "Bildirishnomalar brauzer sozlamalarida bloklangan."
      : "Bildirishnomalarga ruxsat berilmadi.");
  }

  const keyResponse = await fetch(buildApiUrl("/api/web-push/vapid-public-key"), {
    headers: getChatAuthHeaders("customer"),
    cache: "no-store",
  });
  const keyJson = await keyResponse.json().catch(() => null);
  if (!keyResponse.ok || !keyJson?.success || !keyJson?.data?.publicKey) {
    throw new Error(keyJson?.message || "Push xizmati hozircha sozlanmagan.");
  }

  const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();

  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: decodeVapidKey(String(keyJson.data.publicKey)) as BufferSource,
    });
  }

  const response = await fetch(buildApiUrl("/api/web-push/subscribe"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...getChatAuthHeaders("customer"),
    },
    body: JSON.stringify({ subscription: subscription.toJSON() }),
    cache: "no-store",
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.success) {
    throw new Error(result?.message || "Push obunasini saqlab bo‘lmadi.");
  }
}

export async function syncExistingGuliWebPush(): Promise<void> {
  if (!isWebPushSupported() || Notification.permission !== "granted") return;
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) return;
  const response = await fetch(buildApiUrl("/api/web-push/subscribe"), {
    method: "POST",
    headers: { "Content-Type": "application/json", ...getChatAuthHeaders("customer") },
    body: JSON.stringify({ subscription: subscription.toJSON() }),
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Mavjud push obunasini akkauntga bog‘lab bo‘lmadi.");
}
