import { memo, useEffect, useState } from "react";

type Props = {
  /** Canonical R2 avatar URL (avatar_url / customer_photo_url from the admin API). */
  src?: string | null;
  /** Name used for the alt text and the initials fallback. */
  name?: string | null;
  size?: number;
  className?: string;
};

const R2_AVATAR_RE = /^https:\/\/(?:media\.gulii\.uz|pub-[a-z0-9-]+\.r2\.dev)\/avatars\//i;

function initialsOf(name?: string | null): string {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "G";
  const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : parts[0].slice(0, 1);
  return letters.toUpperCase();
}

/**
 * One avatar for every admin section (orders, order details, customers, chat).
 * Shows the R2 image when available and falls back to initials, so a missing or
 * broken image never leaves an empty circle.
 */
function CustomerAvatarBase({ src, name, size = 38, className }: Props) {
  const url = src && R2_AVATAR_RE.test(String(src)) ? String(src) : "";
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [url]);

  const showImage = Boolean(url) && !failed;

  return (
    <span
      className={className}
      style={{
        width: size,
        height: size,
        minWidth: size,
        borderRadius: "50%",
        overflow: "hidden",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        background: "linear-gradient(135deg, #f43f5e 0%, #fb7185 100%)",
        color: "#ffffff",
        fontWeight: 700,
        fontSize: Math.max(11, Math.round(size * 0.4)),
        flexShrink: 0,
      }}
      aria-label={name || "Mijoz"}
    >
      {showImage ? (
        <img
          src={url}
          alt={name || "Mijoz"}
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
          onError={() => setFailed(true)}
        />
      ) : (
        initialsOf(name)
      )}
    </span>
  );
}

export const CustomerAvatar = memo(CustomerAvatarBase);
export default CustomerAvatar;
