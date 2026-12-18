/**
 * Resolve legacy public Supabase Storage URLs to their verified Cloudflare R2
 * public-object equivalents. Private/signed URLs are deliberately untouched.
 *
 * R2 copy layout: <source-bucket>/<original-object-key>
 * Example: product-images/products/item.webp
 */
const R2_PUBLIC_BASE = "https://media.gulii.uz";
const R2_DEVELOPMENT_BASE = "https://pub-03a02e4eb19747dfb7e440384ccc3a7f.r2.dev";
const PUBLIC_MEDIA_BUCKETS = new Set([
  "product-images",
  "reels-media",
  "video-ads",
  "review-images",
]);

export function resolvePublicMediaUrl(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "";

  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return raw;

    // Route R2 Development URLs through the production custom domain.
    // The original URL is retained by image components as an onError fallback.
    if (url.hostname === new URL(R2_DEVELOPMENT_BASE).hostname) {
      const bucket = url.pathname.split("/").filter(Boolean)[0];
      if (bucket !== "product-images") return raw;
      return `${R2_PUBLIC_BASE}${url.pathname}${url.search}`;
    }

    if (!url.hostname.endsWith(".supabase.co")) return raw;
    const match = url.pathname.match(/^\/storage\/v1\/object\/public\/([^/]+)\/(.+)$/);
    if (!match) return raw;

    const bucket = match[1];
    if (!PUBLIC_MEDIA_BUCKETS.has(bucket)) return raw;

    // Keep the encoded object key and query string intact.
    const objectPath = match[2].replace(/^\/+/, "");
    return `${R2_PUBLIC_BASE}/${bucket}/${objectPath}${url.search}`;
  } catch {
    return raw;
  }
}

/**
 * Homepage category ribbon thumbnails: ask Cloudflare to transform the R2
 * original to a cached 400px WebP instead of downloading the full-size object.
 * If URL transformations are not enabled for the media zone, the component
 * falls back to the original public R2 URL.
 */
export function getCategoryRibbonImageUrl(value: unknown): string {
  const resolved = resolvePublicMediaUrl(value);
  if (!resolved) return "";
  try {
    const url = new URL(resolved);
    if (url.hostname !== "media.gulii.uz" || url.protocol !== "https:") return resolved;
    return `https://media.gulii.uz/cdn-cgi/image/width=400,quality=75,format=webp,fit=scale-down${url.pathname}`;
  } catch {
    return resolved;
  }
}

/** Return responsive WebP variants only for the known 400/800/1600 upload pipeline. */
export function getResponsivePublicImageUrl(value: unknown, width: 400 | 800 | 1600): string {
  const resolved = resolvePublicMediaUrl(value);
  if (!resolved) return "";
  try {
    const url = new URL(resolved);
    if (!/-1600\.webp$/i.test(url.pathname)) return resolved;
    url.pathname = url.pathname.replace(/-1600\.webp$/i, `-${width}.webp`);
    return url.toString();
  } catch {
    return resolved;
  }
}

/** Build a responsive srcSet for images known to use the 400/800/1600 WebP pipeline. */
export function getResponsivePublicImageSrcSet(value: unknown): string | undefined {
  const resolved = resolvePublicMediaUrl(value);
  try {
    if (!/-1600\.webp$/i.test(new URL(resolved).pathname)) return undefined;
  } catch {
    return undefined;
  }
  return ([400, 800, 1600] as const)
    .map((width) => `${getResponsivePublicImageUrl(value, width)} ${width}w`)
    .join(", ");
}


/**
 * Preview-only fallback for diagnosing intermittent Custom Domain resets.
 * Production never uses the rate-limited R2 Development URL.
 */
export function getPreviewR2FallbackUrl(value: unknown): string | null {
  if (typeof window === "undefined" || !window.location.hostname.endsWith(".vercel.app")) {
    return null;
  }
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.hostname !== "media.gulii.uz" || url.protocol !== "https:") return null;
    return `${R2_DEVELOPMENT_BASE}${url.pathname}${url.search}`;
  } catch {
    return null;
  }
}
