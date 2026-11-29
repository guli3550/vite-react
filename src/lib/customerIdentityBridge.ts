// Customer identity bridge: attach the canonical GULI identity to customer APIs.
// Telegram is the only customer identity provider; the web app remains usable
// from any browser and is not restricted to Telegram's platform.

if (typeof window !== "undefined" && !(globalThis as any).__guliCustomerFetchPatched) {
  (globalThis as any).__guliCustomerFetchPatched = true;

  const telegramWebApp = (window as any).Telegram?.WebApp;
  const originalTelegramUser = telegramWebApp?.initDataUnsafe?.user || null;
  (globalThis as any).__guliOriginalTelegramUser = originalTelegramUser;

  // Keep Telegram's signed initDataUnsafe.user intact. A legacy local
  // logout marker must never erase the verified Telegram identity: the
  // canonical Mini App profile and R2 avatar depend on this user ID.


  const nativeFetch = window.fetch.bind(window);
  const customFetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(
      typeof input === "string"
        ? input
        : input instanceof URL
        ? input.href
        : (input as Request).url || ""
    );

    const needsIdentity = url.includes("/api/orders") || url.includes("/api/customer/") || url.includes("/api/reviews");
    if (needsIdentity) {
      const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
      const token = localStorage.getItem("guli_access_token") || "";
      const tg = (window as any).Telegram?.WebApp?.initData || "";
      if (token && !headers.has("Authorization")) headers.set("Authorization", `Bearer ${token}`);
      if (tg && !headers.has("X-Telegram-Init-Data")) headers.set("X-Telegram-Init-Data", tg);
      init = { ...(init || {}), headers };
    }
    return nativeFetch(input, init);
  };

  try {
    Object.defineProperty(window, "fetch", { value: customFetch, writable: true, configurable: true });
  } catch {
    try { (window as any).fetch = customFetch; } catch {
      try { (globalThis as any).fetch = customFetch; } catch (err) { console.warn("[GULI] Could not intercept fetch:", err); }
    }
  }

  const tg = (window as any).Telegram?.WebApp?.initData || "";
  if (tg) {
    try { localStorage.removeItem("guli_telegram_logged_out"); } catch {}
    nativeFetch("/api/customer/sync", {
      method: "POST",
      headers: { "X-Telegram-Init-Data": tg, "Content-Type": "application/json" },
      body: "{}",
    }).catch(() => {});
  }

  // Browser sessions sync only from the signed GULI JWT. No email, phone,
  // avatar, or provider values are accepted from localStorage/body as identity.
  const token = localStorage.getItem("guli_access_token") || "";
  if (token) {
    nativeFetch("/api/customer/sync", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: "{}",
    }).catch(() => {});
  }
}

export {};
