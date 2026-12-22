import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { isGuliStandalone } from "../lib/pwaInstall";
import "./PwaInstallPrompt.css";

const DISMISS_KEY = "guli_pwa_install_dismissed_until_v3";
const DISMISS_MS = 24 * 60 * 60 * 1000;
const APK_DOWNLOAD_URL = "https://github.com/guli3550/vite-react/releases/latest/download/GULI-MARKET.apk";

export function PwaInstallPrompt({ hidden = false }: { hidden?: boolean }) {
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (Capacitor.isNativePlatform() || isGuliStandalone()) return;
    if (window.Telegram?.WebApp?.initData) return;
    if (!/Android/i.test(window.navigator.userAgent)) return;

    try {
      const until = Number(localStorage.getItem(DISMISS_KEY) || 0);
      if (until > Date.now()) return;
    } catch {}

    const showTimer = window.setTimeout(() => setVisible(true), 500);
    const onInstalled = () => setVisible(false);
    window.addEventListener("appinstalled", onInstalled);

    return () => {
      window.clearTimeout(showTimer);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (Capacitor.isNativePlatform() || hidden || !visible || isGuliStandalone()) return null;

  const downloadApk = () => {
    if (busy) return;
    setBusy(true);
    // A direct GitHub Release asset URL returns the signed APK as a file download,
    // rather than opening the release page or invoking the browser's PWA installer.
    window.location.assign(APK_DOWNLOAD_URL);
    window.setTimeout(() => setBusy(false), 2500);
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
        <span>Rasmiy Android ilovasini yuklab oling — tez, qulay va bir zumda!</span>
      </div>
      <button type="button" className="guliPwaInstallButton" onClick={downloadApk} disabled={busy}>
        {busy ? <span className="guliPwaInstallSpinner" aria-label="Yuklanmoqda" /> : "O‘rnatish"}
      </button>
      <button type="button" className="guliPwaInstallClose" onClick={later} aria-label="Keyinroq">×</button>
    </aside>
  );
}
