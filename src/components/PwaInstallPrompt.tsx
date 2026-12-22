import { useCallback, useEffect, useState } from "react";
import { isGuliStandalone } from "../lib/pwaInstall";
import "./PwaInstallPrompt.css";

const DISMISS_KEY = "guli_android_apk_banner_dismissed_until_v1";
const DISMISS_MS = 24 * 60 * 60 * 1000;
const LATEST_APK_ENDPOINT = "/api/latest-android-release";
const FALLBACK_DOWNLOAD_URL = "https://github.com/guli3550/vite-react/releases/latest/download/GULI-MARKET.apk";

type LatestAndroidRelease = {
  version: string;
  downloadUrl: string;
};

export function PwaInstallPrompt({ hidden = false }: { hidden?: boolean }) {
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [latestRelease, setLatestRelease] = useState<LatestAndroidRelease | null>(null);

  const checkLatestRelease = useCallback(async (): Promise<LatestAndroidRelease | null> => {
    try {
      const response = await fetch(LATEST_APK_ENDPOINT, {
        headers: { Accept: "application/json" },
        cache: "no-store",
      });
      if (!response.ok) throw new Error(`Latest Android release lookup failed: ${response.status}`);
      const data = await response.json();
      if (
        data?.success !== true ||
        typeof data?.version !== "string" ||
        typeof data?.downloadUrl !== "string" ||
        !data.downloadUrl.startsWith("https://github.com/guli3550/vite-react/releases/download/")
      ) {
        throw new Error("Latest Android release response is invalid");
      }
      const latest = { version: data.version, downloadUrl: data.downloadUrl };
      setLatestRelease(latest);
      return latest;
    } catch (error) {
      console.warn("[GULI Android install] Latest APK lookup unavailable:", error);
      return null;
    }
  }, []);

  useEffect(() => {
    // This banner is for Android browsers only. It downloads the native APK;
    // it never invokes the browser's PWA installation flow.
    if (isGuliStandalone()) return;
    if (window.Telegram?.WebApp?.initData) return;
    if (!/Android/i.test(window.navigator.userAgent)) return;

    try {
      const until = Number(localStorage.getItem(DISMISS_KEY) || 0);
      if (until > Date.now()) return;
    } catch {}

    let cancelled = false;
    const showTimer = window.setTimeout(() => {
      if (!cancelled) setVisible(true);
    }, 500);

    void checkLatestRelease();
    const refresh = () => {
      if (!cancelled && document.visibilityState === "visible") void checkLatestRelease();
    };
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);

    return () => {
      cancelled = true;
      window.clearTimeout(showTimer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [checkLatestRelease]);

  if (hidden || !visible || isGuliStandalone()) return null;

  const downloadApk = async () => {
    if (busy) return;
    setBusy(true);
    try {
      // Re-check at click time so the button always targets the latest published APK.
      const latest = await checkLatestRelease();
      window.location.assign(latest?.downloadUrl || FALLBACK_DOWNLOAD_URL);
    } finally {
      window.setTimeout(() => setBusy(false), 2500);
    }
  };

  const later = () => {
    setVisible(false);
    try { localStorage.setItem(DISMISS_KEY, String(Date.now() + DISMISS_MS)); } catch {}
  };

  return (
    <aside className="guliPwaInstallPrompt" aria-label="GULI MARKET Android APK yuklab olish">
      <div className="guliPwaInstallIcon" aria-hidden="true">
        <img src="/guli-logo.png" alt="" />
      </div>
      <div className="guliPwaInstallCopy">
        <strong>GULI MARKET Android ilovasini o‘rnating</strong>
        <span>
          {latestRelease
            ? `Eng so‘nggi APK — v${latestRelease.version}`
            : "Rasmiy Android ilovasining eng so‘nggi versiyasini yuklab oling."}
        </span>
      </div>
      <button type="button" className="guliPwaInstallButton" onClick={downloadApk} disabled={busy}>
        {busy ? <span className="guliPwaInstallSpinner" aria-label="Yuklanmoqda" /> : "O‘rnatish"}
      </button>
      <button type="button" className="guliPwaInstallClose" onClick={later} aria-label="Keyinroq">×</button>
    </aside>
  );
}
