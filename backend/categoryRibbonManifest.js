"use strict";

// Pure builder for the homepage category-ribbon manifest (no I/O).
// Shared by the backend publisher and the build-time generator.

const MEDIA_BASE = "https://media.gulii.uz";
const MANIFEST_BUCKET = "product-images";
const MANIFEST_OBJECT_PATH = "manifests/category-ribbon.v1.json";

const SUPABASE_PUBLIC = /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/product-images\/(.+)$/i;
const R2_DEV = /^https:\/\/pub-[a-z0-9]+\.r2\.dev\/product-images\/(.+)$/i;
const MEDIA = /^https:\/\/media\.gulii\.uz\/product-images\/(.+)$/i;

/** Maps any known public product-image URL to its media.gulii.uz (R2) URL; "" if unknown. */
function toMediaUrl(value) {
  const raw = String(value || "").trim();
  let match = raw.match(MEDIA) || raw.match(R2_DEV) || raw.match(SUPABASE_PUBLIC);
  return match ? MEDIA_BASE + "/product-images/" + match[1] : "";
}

function canonicalCategory(name) {
  const trimmed = String(name || "").trim();
  const lower = trimmed.toLowerCase();
  if (lower === "penyuar" || lower === "pinyuar") return "Penyuar";
  if (lower === "pijama") return "Pijama";
  if (lower === "byusgalter" || lower === "byustgalter") return "Byusgalter";
  if (lower === "mayka") return "Mayka";
  if (lower === "tursik" || lower === "trusik") return "Tursik";
  return trimmed;
}

function toArray(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function timeOf(value) {
  const normalized = String(value || "").replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00");
  const parsed = Date.parse(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * rows: active product rows (Supabase column names).
 * Newest products first, at most `maxPerCategory` per canonical category, so a
 * newly uploaded product shows up in the first rotation.
 */
function buildCategoryRibbonManifest(rows, options = {}) {
  const maxPerCategory = Math.max(1, Number(options.maxPerCategory) || 12);
  const now = options.now instanceof Date ? options.now : new Date();
  const sorted = (Array.isArray(rows) ? rows : [])
    .filter((row) => row && row.id && row.active !== false)
    .slice()
    .sort((a, b) => timeOf(b.created_at) - timeOf(a.created_at));

  const perCategory = new Map();
  const items = [];
  for (const row of sorted) {
    const category = canonicalCategory(row.category);
    if (!category) continue;
    const images = toArray(row.images).map(toMediaUrl).filter(Boolean);
    const image = toMediaUrl(row.image) || images[0] || "";
    if (!image) continue;

    const key = category.toLowerCase();
    const used = perCategory.get(key) || 0;
    if (used >= maxPerCategory) continue;
    perCategory.set(key, used + 1);

    const price = Number(row.price || 0);
    const oldPrice = row.old_price == null ? undefined : Number(row.old_price);
    items.push({
      id: String(row.id),
      category,
      image,
      product: {
        id: row.id,
        product_code: String(row.product_code || "").trim() || undefined,
        name: row.name || row.title || "",
        title: row.title || row.name || "",
        category: row.category || "",
        price,
        oldPrice,
        old_price: oldPrice,
        image,
        images,
        description: row.description || "",
        sizes: toArray(row.sizes),
        colors: toArray(row.colors),
        rating: Number(row.rating || 0),
        reviews: Number(row.reviews || 0),
        stock: Number(row.stock || 0),
        featured: Boolean(row.featured),
        active: true,
        sort_order: Number(row.sort_order || 0),
        discount: oldPrice && oldPrice > price ? Math.round((1 - price / oldPrice) * 100) : undefined,
      },
    });
  }

  return { version: 1, generatedAt: now.toISOString(), items };
}


const PROFILE_PRODUCTS_MANIFEST_OBJECT_PATH = "manifests/profile-products.v1.json";

/**
 * Lightweight public profile feed. Only the fields needed to paint product
 * tiles are included; full product details are fetched by ID after a click.
 */
function buildProfileProductsManifest(rows, options = {}) {
  const now = options.now instanceof Date ? options.now : new Date();
  const sorted = (Array.isArray(rows) ? rows : [])
    .filter((row) => row && row.id != null && row.active !== false)
    .slice()
    .sort((a, b) => timeOf(b.created_at) - timeOf(a.created_at));

  const seen = new Set();
  const items = [];
  for (const row of sorted) {
    const id = String(row.id);
    if (seen.has(id)) continue;
    const images = toArray(row.images).map(toMediaUrl).filter(Boolean);
    const image = toMediaUrl(row.image) || images[0] || "";
    if (!image) continue;
    seen.add(id);
    items.push({
      id,
      category: String(row.category || ""),
      image,
      price: Number(row.price || 0),
      featured: Boolean(row.featured),
      sortOrder: Number(row.sort_order || 0),
    });
  }
  return { version: 1, generatedAt: now.toISOString(), items };
}

module.exports = {
  buildCategoryRibbonManifest,
  buildProfileProductsManifest,
  PROFILE_PRODUCTS_MANIFEST_OBJECT_PATH,
  toMediaUrl,
  canonicalCategory,
  MANIFEST_BUCKET,
  MANIFEST_OBJECT_PATH,
};
