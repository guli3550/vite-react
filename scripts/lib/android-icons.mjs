// Shared renderer for the GULI launcher icons.
// Used by generate-android-icons.mjs (build) and verify-apk-icons.mjs (CI check),
// so the verifier compares the APK against exactly what the generator produces.
import sharp from 'sharp';

export const SOURCE = 'public/guli-logo.png';
export const FALLBACK_BG = '#fff9fa';
export const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
export const LEGACY_DP = 48;
export const ADAPTIVE_DP = 108;
// Logo occupies 62% of the adaptive canvas: inside the 66/108dp safe zone.
const SAFE_ZONE = 0.62;

function toHex([r, g, b]) {
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
}

export async function loadSource() {
  const flat = await sharp(SOURCE).flatten({ background: '#ffffff' }).removeAlpha().png().toBuffer();
  const { width, height } = await sharp(flat).metadata();
  if (!width || !height || width < 512 || height < 512) {
    throw new Error(`${SOURCE} is too small or unreadable (${width}x${height}); need at least 512x512`);
  }
  const { data, info } = await sharp(flat).raw().toBuffer({ resolveWithObject: true });
  const ch = info.channels;
  const px = (x, y) => {
    const i = (y * info.width + x) * ch;
    return [data[i], data[i + 1], data[i + 2]];
  };
  const pts = [px(2, 2), px(info.width - 3, 2), px(2, info.height - 3), px(info.width - 3, info.height - 3)];
  const avg = [0, 1, 2].map((k) => Math.round(pts.reduce((s, p) => s + p[k], 0) / 4));
  const spread = Math.max(...pts.map((p) => Math.max(...p.map((v, k) => Math.abs(v - avg[k])))));
  // Uniform corners => use the logo's own background so the adaptive icon has no visible box.
  const bg = spread <= 12 ? toHex(avg) : FALLBACK_BG;
  return { flat, width, height, bg };
}

export async function renderLegacy(src, size) {
  return sharp(src.flat).resize(size, size, { fit: 'contain', background: src.bg }).png().toBuffer();
}

export async function renderRound(src, size) {
  const square = await renderLegacy(src, size);
  const mask = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#fff"/></svg>`
  );
  return sharp(square).ensureAlpha().composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
}

export async function renderForeground(src, size) {
  const inner = Math.round(size * SAFE_ZONE);
  const logo = await sharp(src.flat).resize(inner, inner, { fit: 'contain', background: src.bg }).png().toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background: src.bg } })
    .composite([{ input: logo, gravity: 'center' }])
    .png()
    .toBuffer();
}

// Mean absolute difference over RGBA bytes (0-255). Used by the APK verifier.
export async function meanAbsDiff(a, b) {
  const [ra, rb] = await Promise.all([
    sharp(a).ensureAlpha().raw().toBuffer({ resolveWithObject: true }),
    sharp(b).ensureAlpha().raw().toBuffer({ resolveWithObject: true }),
  ]);
  if (ra.info.width !== rb.info.width || ra.info.height !== rb.info.height) return Infinity;
  let sum = 0;
  for (let i = 0; i < ra.data.length; i += 1) sum += Math.abs(ra.data[i] - rb.data[i]);
  return sum / ra.data.length;
}
