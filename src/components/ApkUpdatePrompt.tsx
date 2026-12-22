import { useEffect, useState } from "react";
import { App as CapacitorApp } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { Capacitor } from "@capacitor/core";
import "./ApkUpdatePrompt.css";

const RELEASE_API = "https://gulii.uz/api/latest-android-release";
const CACHE_KEY = "guli_apk_update_check_v1";
// Recheck once per 24 hours per installed APK; reuse the cached result between launches.
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

type UpdateInfo = { version: string; downloadUrl: string };
type UpdateCache = {
  checkedAt: number;
  latest: UpdateInfo | null;
};

function compareVersions(left: string, right: string): number {
  const a = left.replace(/^v/i, "").split(/[.+-]/).map((part) => Number(part) || 0);
  const b = right.replace(/^v/i, "").split(/[.+-]/).map((part) => Number(part) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const delta = (a[i] || 0) - (b[i] || 0);
    if (delta !== 0) return delta > 0 ? 1 : -1;
  }
  return 0;
}

function readCache(): UpdateCache | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as UpdateCache;
    if (
      !Number.isFinite(value?.checkedAt) ||
      (value.latest !== null &&
        (typeof value.latest?.version !== "string" ||
          typeof value.latest?.downloadUrl !== "string" ||
          !value.latest.downloadUrl.startsWith("https://github.com/guli3550/vite-react/releases/download/")))
    ) return null;
    return value;
  } catch {
    return null;
  }
}

function writeCache(value: UpdateCache) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(value)); } catch {}
}

export function ApkUpdatePrompt() {
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let cancelled = false;

    const checkOncePerDay = async () => {
      let installedVersion = "";
      try {
        const installed = await CapacitorApp.getInfo();
        installedVersion = installed.version || "";
      } catch (error) {
        console.warn("[GULI APK] Installed version unavailable:", error);
        return;
      }
      if (!installedVersion || cancelled) return;

      // Reuse the last result across app restarts. A cached update remains
      // visible for the whole day; a cached "up to date" result stays hidden.
      const cached = readCache();
      if (cached) {
        const cachedUpdate =
          cached.latest && compareVersions(cached.latest.version, installedVersion) > 0
            ? cached.latest
            : null;
        setUpdate(cachedUpdate);
        if (Date.now() - cached.checkedAt < CHECK_INTERVAL_MS) return;
      }

      // Persist the attempt timestamp before the request: even offline or on
      // API failure, this installation won't repeatedly hit the endpoint.
      const attemptCache: UpdateCache = {
        checkedAt: Date.now(),
        latest: cached?.latest ?? null,
      };
      writeCache(attemptCache);

      try {
        const response = await fetch(RELEASE_API, {
          headers: { Accept: "application/json" },
          cache: "no-store",
        });
        if (!response.ok) throw new Error(`Release lookup failed: ${response.status}`);
        const release = await response.json();
        const latestVersion = String(release?.version || "").trim();
        const downloadUrl = String(release?.downloadUrl || "").trim();
        if (
          release?.success !== true ||
          !latestVersion ||
          !downloadUrl.startsWith("https://github.com/guli3550/vite-react/releases/download/")
        ) throw new Error("Invalid latest APK release response");

        const latest =
          compareVersions(latestVersion, installedVersion) > 0
            ? { version: latestVersion, downloadUrl }
            : null;
        if (!cancelled) setUpdate(latest);
        writeCache({ checkedAt: Date.now(), latest });
      } catch (error) {
        console.warn("[GULI APK] Daily update check unavailable; keeping cached result:", error);
        // Keep prior cached update (if any) and today's attempt timestamp.
        if (!cancelled && cached?.latest && compareVersions(cached.latest.version, installedVersion) > 0) {
          setUpdate(cached.latest);
        }
      }
    };

    void checkOncePerDay();
    return () => { cancelled = true; };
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
