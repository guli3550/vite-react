// Build-time fallback. Replaced with the current active product list by
// scripts/generate-category-ribbon-manifest.mjs during npm run build.
export const BUNDLED_PROFILE_PRODUCTS_MANIFEST = {
  version: 1,
  generatedAt: "1970-01-01T00:00:00.000Z",
  items: [],
} as const;
