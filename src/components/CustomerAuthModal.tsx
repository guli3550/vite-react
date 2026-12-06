import React, { useEffect, useRef, useState } from "react";
import type { Language } from "../utils/translations";
import { getApiBaseUrl } from "../lib/apiOrigin";
import { GULI_LOGO_BASE64 } from "../utils/guliLogoBase64";
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { AppLauncher } from "@capacitor/app-launcher";
import { Browser } from "@capacitor/browser";

export interface AuthUser {
  id: string;
  username?: string | null;
  full_name?: string | null;
  phone?: string | null;
  avatar_url?: string | null;
  provider?: "telegram";
  created_at?: string;
  telegram_id?: number | null;
  telegram_username?: string | null;
  telegram_photo_url?: string | null;
}

interface CustomerAuthModalProps {
  isOpen: boolean;
  onClose?: () => void;
  onSuccess: (user: AuthUser, token?: string) => void;
  language: Language;
  initialTab?: "signin" | "signup" | "otp";
  forceGate?: boolean;
  customTitle?: string;
  customSubtitle?: string;
}

type Status = "idle" | "waiting" | "ready";
const API = getApiBaseUrl();

async function api(path: string, options: RequestInit = {}) {
  const method = String(options.method || "GET").toUpperCase();
  const url = `${API}${path}`;
  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      headers: { "Content-Type": "application/json", Accept: "application/json", ...(options.headers || {}) },
      cache: "no-store",
    });
  } catch (cause) {
    // Native WebView often reduces CORS, DNS, TLS and gateway failures to the
    // same TypeError("Failed to fetch"). Expose the exact safe endpoint so the
    // failing hop can be identified without logging tokens or request bodies.
    let host = "API manzili noma'lum";
    try { host = new URL(url).host; } catch {}
    const detail = cause instanceof Error ? cause.message : "NetworkError";
    console.error("[Telegram auth network]", { method, path, host, detail });
    throw new Error(`Telegram API ga ulanib bo‘lmadi: ${method} ${path} (${host}). ${detail}`);
  }
  const text = await response.text();
  let json: any = {};
  try { json = text ? JSON.parse(text) : {}; } catch {
    throw new Error(`Telegram API noto‘g‘ri javob qaytardi: ${method} ${path} (HTTP ${response.status}).`);
  }
  if (!response.ok || json?.success === false) {
    throw new Error(json?.message || `Telegram API xatosi: ${method} ${path} (HTTP ${response.status}).`);
  }
  return json?.data ?? json;
}

export const CustomerAuthModal: React.FC<CustomerAuthModalProps> = ({
  isOpen, onClose, onSuccess, language = "uz", initialTab = "signin", forceGate = false, customTitle, customSubtitle,
}) => {
  const [status, setStatus] = useState<Status>("idle");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const pollRef = useRef<number | null>(null);
  const exchangeInFlightRef = useRef(false);
  const warmSessionRef = useRef<Promise<any> | null>(null);
  const warmSessionDataRef = useRef<any>(null);
  const pollNowRef = useRef<(() => Promise<void>) | null>(null);
  const pollInFlightRef = useRef(false);

  const clearPolling = () => {
    if (pollRef.current) window.clearInterval(pollRef.current);
    pollRef.current = null;
  };

  useEffect(() => () => { clearPolling(); }, []);
  useEffect(() => {
    if (!isOpen) { clearPolling(); pollNowRef.current = null; exchangeInFlightRef.current = false; warmSessionDataRef.current = null; return; }
    setStatus("idle"); setError(null); setSuccess(null); setLoading(false); exchangeInFlightRef.current = false;
    // Pre-create the short-lived Telegram session while the modal is visible.
    // The tap then opens Telegram without waiting for a cold API request.
    warmSessionRef.current = api("/api/v1/auth/init-session", { method: "POST", body: JSON.stringify({}) })
      .then((data) => { warmSessionDataRef.current = data; return data; })
      .catch(() => null);
    return () => { warmSessionRef.current = null; };
  }, [isOpen, initialTab]);

  useEffect(() => {
    let removeListener: (() => void) | null = null;
    const checkOnResume = () => {
      if (document.visibilityState === "visible") void pollNowRef.current?.();
    };
    // Android may pause WebView timers while Telegram is foregrounded. Resume
    // the pending check on both Capacitor lifecycle and browser visibility/focus.
    if (Capacitor.isNativePlatform()) {
      void App.addListener("appStateChange", ({ isActive }) => {
        if (isActive) void pollNowRef.current?.();
      }).then((handle) => { removeListener = () => { void handle.remove(); }; });
    }
    document.addEventListener("visibilitychange", checkOnResume);
    window.addEventListener("focus", checkOnResume);
    return () => {
      removeListener?.();
      document.removeEventListener("visibilitychange", checkOnResume);
      window.removeEventListener("focus", checkOnResume);
    };
  }, []);

  const completeLogin = (data: any) => {
    const rawUsername = String(data?.user?.telegram_username || data?.user?.username || "").trim().replace(/^@+/, "");
    const user: AuthUser = {
      id: String(data?.user?.id || ""),
      phone: data?.user?.phone_number || null,
      username: rawUsername || null,
      full_name: data?.user?.full_name || null,
      avatar_url: data?.user?.telegram_photo_url || data?.user?.avatar_url || null,
      provider: "telegram",
      telegram_id: data?.user?.telegram_id ?? null,
      telegram_username: rawUsername || null,
      telegram_photo_url: data?.user?.telegram_photo_url || null,
      created_at: data?.user?.created_at,
    };
    if (!user.id || !data?.access_token) throw new Error("Auth javobi to‘liq emas.");
    localStorage.setItem("guli_access_token", data.access_token);
    if (data.refresh_token) localStorage.setItem("guli_refresh_token", data.refresh_token);
    localStorage.setItem("guli_auth_user", JSON.stringify(user));
    setSuccess("✅ Muvaffaqiyatli kirdingiz! GULI hisobingiz ochilmoqda...");
    setStatus("idle");
    if (Capacitor.isNativePlatform()) void Browser.close().catch(() => {});
    onSuccess(user, data.access_token);
    window.setTimeout(() => window.location.reload(), 450);
  };

  const exchangeSession = async (sessionId: string, ticket: string) => {
    if (exchangeInFlightRef.current) return;
    exchangeInFlightRef.current = true;
    clearPolling();
    setStatus("ready");
    setError(null);
    setSuccess("🔐 Telegram tasdig‘i olindi. Hisobingizga xavfsiz kirilmoqda...");
    let lastError: unknown = null;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const exchanged = await api("/api/v1/auth/exchange", { method: "POST", body: JSON.stringify({ session_id: sessionId, exchange_ticket: ticket }) });
        completeLogin(exchanged);
        exchangeInFlightRef.current = false;
        return;
      } catch (e) {
        lastError = e;
        if (attempt < 3) await new Promise(resolve => window.setTimeout(resolve, attempt * 700));
      }
    }
    exchangeInFlightRef.current = false;
    const message = lastError instanceof Error ? lastError.message : "Avtomatik login bajarilmadi.";
    setStatus("idle"); setSuccess(null); setError(`Telegram tasdig‘i olindi, lekin login yakunlanmadi: ${message}`);
  };

  const start = async () => {
    if (loading || status === "waiting" || status === "ready" || exchangeInFlightRef.current) return;
    setLoading(true); setError(null); setSuccess(null); clearPolling(); exchangeInFlightRef.current = false;
    let popup: Window | null = null;
    // Keep the existing browser-tab handoff for ordinary browsers. Native APK
    // opens Telegram directly and never creates an about:blank window.
    if (!Capacitor.isNativePlatform()) {
      try { popup = window.open("about:blank", "_blank"); } catch {}
    }
    try {
      // Reuse a successful pre-warmed session. If pre-warming failed, retry
      // init-session on the actual button tap instead of reusing a cached null.
      let r = warmSessionDataRef.current;
      if (!r && warmSessionRef.current) {
        try { r = await warmSessionRef.current; } catch { r = null; }
      }
      if (!r) {
        r = await api("/api/v1/auth/init-session", { method: "POST", body: JSON.stringify({}) });
        warmSessionDataRef.current = r;
      }
      const id = r?.session_id; const ticket = r?.exchange_ticket; const url = r?.telegram_url || r?.deep_link;
      if (!id || !ticket || !url) throw new Error("Telegram ulanish sessiyasi to‘liq yaratilmadi.");
      if (Capacitor.isNativePlatform()) {
        let launched = false;
        try {
          const parsed = new URL(url);
          const bot = parsed.hostname === "t.me" ? parsed.pathname.split("/").filter(Boolean)[0] : "";
          const start = parsed.searchParams.get("start");
          if (bot && start) {
            await AppLauncher.openUrl({ url: `tg://resolve?domain=${encodeURIComponent(bot)}&start=${encodeURIComponent(start)}` });
            launched = true;
          }
        } catch {}
        if (!launched) await Browser.open({ url, presentationStyle: "popover" });
      } else if (popup && !popup.closed) {
        try { popup.location.href = url; } catch { window.location.href = url; }
      } else {
        window.location.href = url;
      }
      setLoading(false); setStatus("waiting"); setSuccess(null); setError(null);
      const startedAt = Date.now();
      const poll = async () => {
        if (exchangeInFlightRef.current || pollInFlightRef.current) return;
        if (Date.now() - startedAt > 300000) { clearPolling(); pollNowRef.current = null; setStatus("idle"); setError("Sessiya muddati tugadi. Qaytadan boshlang."); return; }
        pollInFlightRef.current = true;
        try {
          const statusData = await api(`/api/v1/auth/check-status/${encodeURIComponent(id)}`, { method: "GET" });
          const state = String(statusData?.status || "").toUpperCase();
          if (state === "EXPIRED") { clearPolling(); pollNowRef.current = null; setStatus("idle"); setError("Sessiya muddati tugadi. Qaytadan boshlang."); return; }
          if (state === "READY") { clearPolling(); pollNowRef.current = null; await exchangeSession(id, ticket); }
          else if (state === "VERIFIED") { clearPolling(); pollNowRef.current = null; setStatus("idle"); setSuccess(null); setError("Auth sessiyasi allaqachon ishlatilgan. Xavfsizlik sababli yangi Telegram login sessiyasini boshlang."); }
        } catch (e) {
          const message = e instanceof Error ? e.message : "Auth status tekshiruvida xatolik.";
          if (/sessiya topilmadi|session topilmadi/i.test(message)) setError(message);
        } finally { pollInFlightRef.current = false; }
      };
      pollNowRef.current = poll;
      pollRef.current = window.setInterval(() => { void poll(); }, 1200);
    } catch (e) {
      try { popup?.close(); } catch {}
      setLoading(false); setStatus("idle"); setError(e instanceof Error ? e.message : "Telegram orqali ulanishda xatolik.");
    }
  };

  if (!isOpen) return null;
  const isRu = language === "ru";
  const isEn = language === "en";

  const defaultTitle = isRu
    ? "Вход через Telegram"
    : isEn
    ? "Sign in with Telegram"
    : "Telegram orqali kirish";

  const defaultSubtitle = isRu
    ? "Ваш номер телефона будет безопасно подтвержден через Telegram."
    : isEn
    ? "Your phone number will be securely verified via Telegram."
    : "Telefon raqamingiz Telegram orqali xavfsiz tasdiqlanadi.";

  const title = customTitle || defaultTitle;
  const subtitle = customSubtitle || defaultSubtitle;
  const waiting = status === "waiting" || status === "ready";

  const buttonText = loading
    ? (isRu ? "⏳ Открытие Telegram…" : isEn ? "⏳ Opening Telegram…" : "⏳ Telegram ochilmoqda…")
    : status === "ready"
    ? (isRu ? "🔐 Подтверждено…" : isEn ? "🔐 Verified…" : "🔐 Tasdiqlandi…")
    : status === "waiting"
    ? (isRu ? "📲 Ожидание подтверждения в Telegram…" : isEn ? "📲 Waiting for Telegram verification…" : "📲 Telegram tasdig‘i kutilmoqda…")
    : (isRu ? "Telegram orqali davom etish" : isEn ? "Continue with Telegram" : "Telegram orqali davom etish");

  const closeLabel = isRu ? "Закрыть" : isEn ? "Close" : "Yopish";
  const waitingHint = isRu ? (
    <>В Telegram нажмите кнопку <b>Start</b>, затем <b>Отправить мой номер телефона</b>. Браузер автоматически завершит вход.</>
  ) : isEn ? (
    <>In Telegram, click <b>Start</b>, then click <b>Share Phone Number</b>. Browser will automatically complete sign-in.</>
  ) : (
    <>Telegramda <b>Start</b> tugmasini bosing, keyin <b>Telefon raqamimni yuborish</b> tugmasini bosing. Brauzer tasdiqdan keyin avtomatik kiradi.</>
  );

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 999999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        background: "linear-gradient(180deg, rgba(30,12,18,.72), rgba(20,8,13,.82))",
        backdropFilter: "blur(10px)",
        WebkitBackdropFilter: "blur(10px)",
      }}
      onClick={(e) => { if (!forceGate && e.target === e.currentTarget) onClose?.(); }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 420,
          maxHeight: "min(92vh, 720px)",
          overflowY: "auto",
          borderRadius: 28,
          padding: "26px 22px max(22px, env(safe-area-inset-bottom))",
          background: "var(--bg-card, #ffffff)",
          backgroundImage: "linear-gradient(180deg, rgba(255,255,255,.65), rgba(255,255,255,0) 40%)",
          color: "var(--text-main, #21191c)",
          boxShadow: "0 30px 80px rgba(90, 30, 45, .28), 0 0 0 1px rgba(255,255,255,.5) inset",
          border: "1px solid var(--border-color, #f0dfe3)",
          boxSizing: "border-box",
        }}
      >
        {/* GULI brand header */}
        <div style={{ textAlign: "center", marginBottom: 20 }}>
          <div
            style={{
              width: 62,
              height: 62,
              margin: "0 auto 12px auto",
              borderRadius: "50%",
              padding: 3,
              background: "linear-gradient(135deg, #f09433 0%, #e6683c 25%, #dc2743 50%, #cc2366 75%, #bc1888 100%)",
              boxShadow: "0 8px 24px rgba(225, 29, 72, 0.25)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <div
              style={{
                width: "100%",
                height: "100%",
                borderRadius: "50%",
                background: "#ffffff",
                padding: 3,
                display: "grid",
                placeItems: "center",
                overflow: "hidden",
                boxSizing: "border-box",
              }}
            >
              <img
                src={GULI_LOGO_BASE64}
                alt="GULI Market"
                draggable={false}
                style={{ width: "100%", height: "100%", objectFit: "contain" }}
              />
            </div>
          </div>

          <div
            style={{
              fontFamily: 'Georgia, "Times New Roman", serif',
              fontSize: 18,
              fontWeight: 800,
              letterSpacing: "4px",
              background: "linear-gradient(135deg, #9f1239 0%, #e11d48 50%, #8f2945 100%)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
              filter: "drop-shadow(0 2px 4px rgba(159, 18, 57, 0.12))",
              textTransform: "uppercase",
            }}
          >
            GULI MARKET
          </div>

          <div
            style={{
              fontSize: 11,
              fontWeight: 600,
              letterSpacing: "1px",
              color: "var(--primary, #e11d48)",
              marginTop: 4,
              opacity: 0.85,
            }}
          >
            ✨ RASMIY BREND DO‘KONI ✨
          </div>
        </div>

        {/* Auth card — real Telegram sign-in, restyled only */}
        <div
          style={{
            borderRadius: 20,
            padding: "20px 16px",
            background: "var(--bg-card-sub, #faf1f3)",
            border: "1px solid var(--border-color, #f0dfe3)",
          }}
        >
          <div style={{ textAlign: "center", marginBottom: 16 }}>
            <div
              style={{
                width: 48,
                height: 48,
                margin: "0 auto 12px auto",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                borderRadius: "50%",
                background: "var(--bg-card, #ffffff)",
                boxShadow: "0 6px 18px rgba(34,158,217,.28)",
              }}
            >
              <svg width="26" height="26" viewBox="0 0 240 240" fill="none" xmlns="http://www.w3.org/2000/svg">
                <circle cx="120" cy="120" r="120" fill="url(#tg_auth_modal_grad)" />
                <path d="M183.9 61.2L35.6 118.4C25.4 122.5 25.5 128.2 33.8 130.8L71.9 142.7L160.1 87C164.3 84.4 168.1 85.9 164.9 88.7L93.5 153.2L90.7 195.4C94.8 195.4 96.6 193.5 98.9 191.3L120.5 170.3L165.4 203.4C173.7 208 179.6 205.6 181.7 195.7L211.1 57.5C214.1 45.4 206.5 40 183.9 61.2Z" fill="white" />
                <defs>
                  <linearGradient id="tg_auth_modal_grad" x1="120" y1="0" x2="120" y2="240" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#2AABEE" />
                    <stop offset="1" stopColor="#229ED9" />
                  </linearGradient>
                </defs>
              </svg>
            </div>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: "var(--text-main, #21191c)" }}>{title}</h2>
            <p style={{ margin: "7px 0 0", color: "var(--text-muted, #8b787e)", lineHeight: 1.45, fontSize: 12.5 }}>
              {subtitle}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              style={{ padding: 12, borderRadius: 14, marginBottom: 12, background: "rgba(220,38,38,.10)", color: "#b91c1c", fontSize: 13 }}
            >
              {error}
            </div>
          )}
          {success && (
            <div
              role="status"
              style={{ padding: 12, borderRadius: 14, marginBottom: 12, background: "rgba(34,197,94,.10)", color: "#15803d", fontSize: 13 }}
            >
              {success}
            </div>
          )}

          <button
            type="button"
            onClick={start}
            disabled={loading || waiting}
            style={{
              width: "100%",
              minHeight: 50,
              padding: "14px 18px",
              border: 0,
              borderRadius: 16,
              cursor: loading || waiting ? "wait" : "pointer",
              fontSize: 14.5,
              fontWeight: 800,
              background: "#229ED9",
              color: "white",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 10,
              boxShadow: "0 8px 20px rgba(34,158,217,.32)",
              opacity: loading || waiting ? 0.75 : 1,
              transition: "transform .15s ease, opacity .15s ease",
            }}
          >
            <svg width="19" height="19" viewBox="0 0 240 240" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ flexShrink: 0 }}>
              <path d="M183.9 61.2L35.6 118.4C25.4 122.5 25.5 128.2 33.8 130.8L71.9 142.7L160.1 87C164.3 84.4 168.1 85.9 164.9 88.7L93.5 153.2L90.7 195.4C94.8 195.4 96.6 193.5 98.9 191.3L120.5 170.3L165.4 203.4C173.7 208 179.6 205.6 181.7 195.7L211.1 57.5C214.1 45.4 206.5 40 183.9 61.2Z" fill="white" />
            </svg>
            <span>{buttonText}</span>
          </button>

          {waiting && (
            <div
              style={{
                marginTop: 12,
                padding: 12,
                borderRadius: 14,
                background: "var(--bg-card, #ffffff)",
                border: "1px solid var(--border-color, #f0dfe3)",
                color: "var(--text-main, #21191c)",
                fontSize: 12.5,
                lineHeight: 1.5,
              }}
            >
              {waitingHint}
            </div>
          )}
        </div>

        {!forceGate && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            style={{
              width: "100%",
              minHeight: 44,
              marginTop: 12,
              padding: 11,
              border: 0,
              background: "transparent",
              color: "var(--text-muted, #8b787e)",
              cursor: "pointer",
              opacity: 0.85,
              fontSize: 13,
              fontWeight: 700,
            }}
          >
            {closeLabel}
          </button>
        )}
      </div>
    </div>
  );
};
