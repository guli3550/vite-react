import { useCallback, useEffect, useState } from "react";
import { isGuliStandalone } from "../lib/pwaInstall";
import "./PwaInstallPrompt.css";

const DISMISS_KEY = "guli_pwa_install_dismissed_until_v4";
const DISMISS_MS = 24 * 60 * 60 * 1000;
const RELEASE_API = "https://api.github.com/repos/guli3550/vite-react/releases/latest";
const FALLBACK_DOWNLOAD_URL = "https://github.com/guli3550/vite-react/releases/latest/download/GULI-MARKET.apk";
const RELEASE_CHECK_INTERVAL_MS = 15 * 60 * 1000;

type LatestAndroidRelease = {
  version: string;
  downloadUrl: string;
};

function parseLatestAndroidRelease(release: any): LatestAndroidRelease | null {
  const tag = String(release?.tag_name || "").trim();
  const version = tag.replace(/^android-v/i, "").replace(/^v/i, "");
  const asset = Array.isArray(release?.assets)
    ? release.assets.find((item: any) =>
        item?.name === "GULI-MARKET.apk" &&
        item?.state === "uploaded" &&
        Number(item?.size) > 0 &&
        typeof item?.browser_download_url === "string"
      )
    : null;

  if (!version || !asset?.browser_download_url) return null;
  return { version, downloadUrl: String(asset.browser_download_url) };
}

export function PwaInstallPrompt({ hidden = false }: { hidden?: boolean }) {
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [latestRelease, setLatestRelease] = useState<LatestAndroidRelease | null>(null);

  const checkLatestRelease = useCallback(async (): Promise<LatestAndroidRelease | null> => {
    try {
      const response = await fetch(RELEASE_API, {
        headers: {
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
        },
        cache: "no-store",
      });
      if (!response.ok) throw new Error(`GitHub release lookup failed: ${response.status}`);
      const release = await response.json();
      const latest = parseLatestAndroidRelease(release);
      if (!latest) throw new Error("Latest GitHub Release has no valid GULI-MARKET.apk asset");
      setLatestRelease(latest);
      return latest;
    } catch (error) {
      console.warn("[GULI web install] Latest APK lookup unavailable:", error);
      return null;
    }
  }, []);

  useEffect(() => {
    if (isGuliStandalone()) return;
    if (window.Telegram?.WebApp?.initData) return;
    if (!/Android/i.test(window.navigator.userAgent)) return;

    try {
      const until = Number(localStorage.getItem(DISMISS_KEY) || 0);
      if (until > Date.now()) return;
    } catch {}

    let cancelled = false;
    let lastReleaseCheckAt = 0;
    let releaseCheckInFlight = false;

    const refreshLatestRelease = async (force = false) => {
      if (cancelled || releaseCheckInFlight || document.visibilityState === "hidden") return;
      const now = Date.now();
      if (!force && now - lastReleaseCheckAt < RELEASE_CHECK_INTERVAL_MS) return;
      lastReleaseCheckAt = now;
      releaseCheckInFlight = true;
      try {
        await checkLatestRelease();
      } finally {
        releaseCheckInFlight = false;
      }
    };

    const showTimer = window.setTimeout(() => setVisible(true), 500);
    const onInstalled = () => setVisible(false);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refreshLatestRelease();
    };

    window.addEventListener("appinstalled", onInstalled);
    window.addEventListener("focus", onVisible);
    window.addEventListener("online", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    void refreshLatestRelease(true);

    return () => {
      cancelled = true;
      window.clearTimeout(showTimer);
      window.removeEventListener("appinstalled", onInstalled);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("online", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [checkLatestRelease]);

  if (hidden || !visible || isGuliStandalone()) return null;

  const downloadApk = async () => {
    if (busy) return;
    setBusy(true);
    try {
      // Resolve the latest published release at click time. No version number or
      // release URL is hardcoded; the APK workflow publishes the same asset name.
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
    <aside className="guliPwaInstallPrompt" aria-label="GULI MARKET Android ilovasini o‘rnatish">
      <div className="guliPwaInstallIcon" aria-hidden="true">
        <img src="/guli-logo.png" alt="" />
      </div>
      <div className="guliPwaInstallCopy">
        <strong>GULI MARKET'ni o‘rnating</strong>
        <span>
          {latestRelease
            ? `Rasmiy Android ilovasi — v${latestRelease.version}. Har doim eng so‘nggi versiya!`
            : "Rasmiy Android ilovasini yuklab oling — tez, qulay va bir zumda!"}
        </span>
      </div>
      <button type="button" className="guliPwaInstallButton" onClick={downloadApk} disabled={busy}>
        {busy ? <span className="guliPwaInstallSpinner" aria-label="Yuklanmoqda" /> : "O‘rnatish"}
      </button>
      <button type="button" className="guliPwaInstallClose" onClick={later} aria-label="Keyinroq">×</button>
    </aside>
  );
}
