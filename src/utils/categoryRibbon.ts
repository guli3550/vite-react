import { useEffect, useState } from "react";
import { BUNDLED_CATEGORY_RIBBON_MANIFEST } from "../data/categoryRibbonManifest.ts";
import {
  CATEGORY_RIBBON_MANIFEST_URL,
  parseCategoryRibbonManifest,
  type CategoryRibbonManifest,
} from "./categoryRibbonCore.ts";

let remoteRequest: Promise<CategoryRibbonManifest | null> | null = null;

/**
 * One tiny static JSON request to the R2 CDN (media.gulii.uz). It never touches
 * /api/products, Supabase or the Render backend. A failure is silent and the
 * bundled manifest stays in use.
 */
function fetchRemoteManifest(): Promise<CategoryRibbonManifest | null> {
  if (!remoteRequest) {
    remoteRequest = fetch(CATEGORY_RIBBON_MANIFEST_URL, {
      headers: { Accept: "application/json" },
      credentials: "omit",
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((json) => parseCategoryRibbonManifest(json))
      .catch(() => null)
      .then((manifest) => {
        // Allow a later mount to retry after a failure.
        if (!manifest) remoteRequest = null;
        return manifest;
      });
  }
  return remoteRequest;
}

/**
 * Bundled manifest first (instant paint, no network), then a newer CDN copy
 * (new products) once the browser is idle.
 */
export function useCategoryRibbonManifest(): CategoryRibbonManifest {
  const [manifest, setManifest] = useState<CategoryRibbonManifest>(BUNDLED_CATEGORY_RIBBON_MANIFEST);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void fetchRemoteManifest().then((remote) => {
        if (cancelled || !remote || remote.items.length === 0) return;
        setManifest((current) => (remote.generatedAt > current.generatedAt ? remote : current));
      });
    }, 1500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  return manifest;
}
