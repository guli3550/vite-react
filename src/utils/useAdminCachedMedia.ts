import { useEffect, useState } from "react";
import { chatMediaCacheKey, isAdminMediaContext, loadAdminMedia } from "./adminMediaCache";

/**
 * Display URL for a private chat image.
 * - Admin panel: served from the persistent cache; downloaded once on the first view.
 * - Anywhere else (customer app): the original URL, unchanged.
 * Returns undefined only while an admin-side cache lookup is still running, so the caller can
 * show a placeholder instead of starting a second download of the same file.
 * If caching is impossible (CORS, network, unsupported type) it falls back to the original URL.
 */
export function useAdminCachedChatImage(url?: string): string | undefined {
  const key = url && isAdminMediaContext() ? chatMediaCacheKey(url) : "";
  const [resolved, setResolved] = useState<{ key: string; src: string } | null>(null);

  useEffect(() => {
    if (!key || !url) return;
    let alive = true;
    void loadAdminMedia(key, url).then((hit) => {
      if (alive) setResolved({ key, src: hit?.url || url });
    });
    return () => {
      alive = false;
    };
  }, [key, url]);

  if (!url) return undefined;
  if (!key) return url;
  return resolved && resolved.key === key ? resolved.src : undefined;
}
