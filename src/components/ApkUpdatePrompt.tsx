import { useEffect, useState } from "react";
import { App as CapacitorApp } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { Capacitor } from "@capacitor/core";
import "./ApkUpdatePrompt.css";

const RELEASE_API = "https://api.github.com/repos/guli3550/vite-react/releases/latest";

type UpdateInfo = { version: string; downloadUrl: string };

function compareVersions(left: string, right: string): number {
  const a = left.replace(/^v/i, "").split(/[.+-]/).map((part) => Number(part) || 0);
  const b = right.replace(/^v/i, "").split(/[.+-]/).map((part) => Number(part) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const delta = (a[i] || 0) - (b[i] || 0);
    if (delta !== 0) return delta > 0 ? 1 : -1;
  }
  return 0;
}

export function ApkUpdatePrompt() {
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let cancelled = false;

    const checkForUpdate = async () => {
      try {
        const [installed, response] = await Promise.all([
          CapacitorApp.getInfo(),
          fetch(RELEASE_API, {
            headers: { Accept: "application/vnd.github+json" },
            cache: "no-store",
          }),
        ]);
        if (!response.ok) return;
        const release = await response.json();
        const tag = String(release?.tag_name || "");
        const latestVersion = tag.replace(/^android-v/i, "").replace(/^v/i, "");
        const apk = Array.isArray(release?.assets)
          ? release.assets.find((asset: any) => asset?.name === "GULI-MARKET.apk")
          : null;
        if (
          cancelled ||
          !installed.version ||
          !latestVersion ||
          !apk?.browser_download_url ||
          compareVersions(latestVersion, installed.version) <= 0
        ) return;

        setUpdate({ version: latestVersion, downloadUrl: String(apk.browser_download_url) });
      } catch (error) {
        console.warn("[GULI APK] Update check skipped:", error);
      }
    };

    void checkForUpdate();
    let appStateListener: { remove: () => Promise<void> } | null = null;
    void CapacitorApp.addListener("appStateChange", ({ isActive }) => {
      if (isActive) void checkForUpdate();
    }).then((listener) => {
      appStateListener = listener;
      if (cancelled) void listener.remove();
    }).catch((error) => {
      console.warn("[GULI APK] Resume update listener unavailable:", error);
    });

    return () => {
      cancelled = true;
      if (appStateListener) void appStateListener.remove();
    };
  }, []);

  if (!Capacitor.isNativePlatform() || !update) return null;

  const installUpdate = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await Browser.open({ url: update.downloadUrl });
    } catch {
      window.open(update.downloadUrl, "_system");
    } finally {
      setBusy(false);
    }
  };

  // X hides the banner only for this app session. No dismissal is persisted:
  // the same outdated APK will be reminded again on the next app launch/resume.
  const dismiss = () => setUpdate(null);

  return (
    <aside className="guliApkUpdatePrompt" aria-label="GULI MARKET yangi versiyasi">
      <div className="guliApkUpdateIcon" aria-hidden="true">
        <img src="/guli-logo.png" alt="" />
      </div>
      <div className="guliApkUpdateCopy">
        <strong>GULI MARKET yangilandi</strong>
        <span>Yangi {update.version} versiyasini o‘rnating</span>
      </div>
      <button type="button" className="guliApkUpdateButton" onClick={installUpdate} disabled={busy}>
        {busy ? "Ochilyapti…" : "Yangilash"}
      </button>
      <button type="button" className="guliApkUpdateClose" onClick={dismiss} aria-label="Keyinroq">×</button>
    </aside>
  );
}
