import type { Product } from "../components/ProductImageGallery.tsx";
import { normalizeCategory } from "./categoryUtils.ts";

/**
 * Pure (React-free) logic of the homepage category ribbon so it can be unit
 * tested with `node --test`.
 */

export interface RibbonEntry {
  /** Product ID (stringified). The shown image and the opened product share it. */
  id: string;
  category: string;
  /** Public R2 image URL on media.gulii.uz. */
  image: string;
  /** Product snapshot used to open the product page without any API call. */
  product: Product;
}

export interface CategoryRibbonManifest {
  version: 1;
  generatedAt: string;
  items: RibbonEntry[];
}

export const CATEGORY_RIBBON_MEDIA_ORIGIN = "https://media.gulii.uz/";
export const CATEGORY_RIBBON_MANIFEST_URL =
  "https://media.gulii.uz/product-images/manifests/category-ribbon.v1.json";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Validates untrusted manifest JSON. Invalid entries are dropped, never thrown. */
export function parseCategoryRibbonManifest(raw: unknown): CategoryRibbonManifest | null {
  if (!isRecord(raw) || raw.version !== 1) return null;
  if (typeof raw.generatedAt !== "string" || !Array.isArray(raw.items)) return null;

  const items: RibbonEntry[] = [];
  const seen = new Set<string>();
  for (const item of raw.items as unknown[]) {
    if (!isRecord(item)) continue;
    const { id, category, image, product } = item;
    if (typeof id !== "string" || !id || seen.has(id)) continue;
    if (typeof category !== "string" || typeof image !== "string") continue;
    if (!image.startsWith(CATEGORY_RIBBON_MEDIA_ORIGIN)) continue;
    if (!isRecord(product)) continue;
    seen.add(id);
    items.push({ id, category, image, product: product as unknown as Product });
  }
  return { version: 1, generatedAt: raw.generatedAt, items };
}

const categoryKey = (name: string) => normalizeCategory(name).toLowerCase();

/** Groups manifest entries by the visible category names (legacy spellings merged). */
export function groupRibbonEntries(
  items: RibbonEntry[],
  categoryNames: string[],
): Record<string, RibbonEntry[]> {
  const byKey = new Map<string, RibbonEntry[]>();
  for (const item of items) {
    const key = categoryKey(item.category);
    if (!key) continue;
    const bucket = byKey.get(key);
    if (bucket) bucket.push(item);
    else byKey.set(key, [item]);
  }
  const result: Record<string, RibbonEntry[]> = {};
  for (const name of categoryNames) {
    result[name] = byKey.get(categoryKey(name)) || [];
  }
  return result;
}

/**
 * Staged reveal: returns the first category (in order) that has at least one
 * image and has not been revealed yet, or null when every card is revealed.
 */
export function pickNextReveal(
  names: string[],
  lengths: Record<string, number>,
  revealed: Record<string, boolean>,
): string | null {
  for (const name of names) {
    if ((lengths[name] || 0) > 0 && !revealed[name]) return name;
  }
  return null;
}

export interface RotationStep {
  category: string;
  index: number;
  nextCursor: number;
}

/**
 * Sequential rotation: each call advances exactly ONE category card, walking
 * the categories in order. After the last category it wraps to the first one,
 * which then shows its next image; an image index wraps to 0 after the last.
 * Categories with fewer than two usable images are skipped.
 */
export function pickNextRotation(
  names: string[],
  lengths: Record<string, number>,
  indices: Record<string, number>,
  cursor: number,
  isBad: (category: string, index: number) => boolean,
): RotationStep | null {
  const count = names.length;
  if (count === 0) return null;
  const start = ((cursor % count) + count) % count;

  for (let offset = 0; offset < count; offset += 1) {
    const categoryIndex = (start + offset) % count;
    const name = names[categoryIndex];
    const length = lengths[name] || 0;
    if (length < 2) continue;
    const current = (indices[name] || 0) % length;
    for (let step = 1; step < length; step += 1) {
      const candidate = (current + step) % length;
      if (!isBad(name, candidate)) {
        return { category: name, index: candidate, nextCursor: (categoryIndex + 1) % count };
      }
    }
  }
  return null;
}
