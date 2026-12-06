import { Capacitor } from "@capacitor/core";

export const CANONICAL_GATEWAY_URL = "https://guli-gateway.parizodabaxtiyorov.workers.dev";
export const LEGACY_RENDER_ORIGIN = "https://guli-lingerie-api.onrender.com";

/**
 * Native Capacitor builds use the Cloudflare Gateway directly. Browser
 * production builds use Vercel's same-origin /api rewrite.
 */
export function getApiBaseUrl(): string {
  if (Capacitor.isNativePlatform()) return CANONICAL_GATEWAY_URL;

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
    const normalized = envUrl.trim().replace(/\/+$/, "");
    if (!/guli-lingerie-api\.onrender\.com/i.test(normalized)) return normalized;
  }

  if (typeof window !== "undefined") {
    const winGlobal = (window as unknown as { __GULI_API_URL?: string }).__GULI_API_URL;
    if (winGlobal && typeof winGlobal === "string" && winGlobal.trim()) {
      return winGlobal.trim().replace(/\/+$/, "");
    }
  }

  return CANONICAL_GATEWAY_URL;
}

export const API_URL = getApiBaseUrl();

export function buildApiUrl(path: string): string {
  const base = getApiBaseUrl();
  const cleanPath = path.startsWith("/") ? path : \`/\${path}\`;
  return \`\${base}\${cleanPath}\`;
}
