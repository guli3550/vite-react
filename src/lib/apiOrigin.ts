import { Capacitor } from "@capacitor/core";

/**
 * Canonical GULI API Origin Resolver.
 *
 * Source of truth hierarchy:
 * 1. import.meta.env.VITE_API_URL (explicit environment override, e.g. local dev)
 * 2. https://guli-gateway.parizodabaxtiyorov.workers.dev (Canonical Cloudflare Gateway proxy)
 *
 * Cloudflare Gateway proxies all requests upstream to Render with keep-alive & connection pooling,
 * preventing ECONNRESET and cold-start socket drops.
 */

export const CANONICAL_GATEWAY_URL = "https://guli-gateway.parizodabaxtiyorov.workers.dev";
export const LEGACY_RENDER_ORIGIN = "https://guli-lingerie-api.onrender.com";

export function getApiBaseUrl(): string {
  // Capacitor WebView runs on https://localhost. Native API requests must use
  // the canonical Cloudflare Gateway directly, not the customer-facing website
  // origin (gulii.uz), whose Vercel rewrite can route to a different backend.
  if (Capacitor.isNativePlatform()) return CANONICAL_GATEWAY_URL;

  // Customer-facing production traffic uses the same-origin /api proxy.
  // This avoids browser CORS/network failures when the canonical Worker is
  // healthy but unreachable from a particular browser/network path.
  // Vercel rewrites /api/* to the canonical Cloudflare gateway.
  if (typeof window !== "undefined") {
    const host = String(window.location.hostname || "").toLowerCase();
    const isGuliProductionHost =
      host === "gulii.uz" ||
      host === "www.gulii.uz" ||
      host === "vite-react-seven-inky-10.vercel.app" ||
      host.endsWith(".vercel.app");
    if (isGuliProductionHost) return "";
  }

  const envUrl = typeof import.meta !== "undefined" && import.meta.env?.VITE_API_URL;
  if (envUrl && typeof envUrl === "string" && envUrl.trim()) {
    const normalized = envUrl.trim().replace(/\\/+$/, "");
    // Production must not silently fall back to the legacy Render origin.
    // That split-origin state is a major source of stale/CORS auth failures.
    if (!/guli-lingerie-api\\.onrender\\.com/i.test(normalized)) return normalized;
  }

  if (typeof window !== "undefined") {
    const winGlobal = (window as unknown as { __GULI_API_URL?: string }).__GULI_API_URL;
    if (winGlobal && typeof winGlobal === "string" && winGlobal.trim()) {
      return winGlobal.trim().replace(/\\/+$/, "");
    }
  }

  return CANONICAL_GATEWAY_URL;
}

export const API_URL = getApiBaseUrl();

export function buildApiUrl(path: string): string {
  const base = getApiBaseUrl();
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  return `${base}${cleanPath}`;
}
