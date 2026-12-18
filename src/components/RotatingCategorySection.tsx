import { memo, useCallback, useEffect, useMemo, useRef, useState, type FC } from "react";
import type { Product } from "./ProductImageGallery";
import { normalizeCategory, type CategoryInfo } from "../utils/categoryUtils";
import { GULI_LOGO_BASE64 } from "../utils/guliLogoBase64";
import { getResponsivePublicImageUrl } from "../utils/resolvePublicMediaUrl";
import { useCategoryRibbonManifest } from "../utils/categoryRibbon.ts";
import {
  groupRibbonEntries,
  pickNextRotation,
  type RibbonEntry,
} from "../utils/categoryRibbonCore.ts";
import { getRibbonWidth } from "../utils/ribbonImageWidth.ts";
import "./RotatingCategorySection.css";

export type { CategoryInfo };

const ROTATION_INTERVAL_MS = 3000;
const FADE_OUT_MS = 160;
const FADE_IN_MS = 60;

/** Per-entry image URL that is known to load. */
const workingSrc = new Map<string, string>();
/** Entries whose image failed to load; they are skipped by the rotation. */
const brokenIds = new Set<string>();

/**
 * Candidate URLs, best first: the variant that suits the network/device (800 or
 * 400), then the 400 variant, then the original R2 object. Images that were not
 * produced by the 400/800/1600 pipeline only have the original.
 */
const thumbCandidates = (entry: RibbonEntry): string[] => {
  const widths: Array<400 | 800> = getRibbonWidth() === 800 ? [800, 400] : [400];
  const list: string[] = [];
  for (const width of widths) {
    const url = getResponsivePublicImageUrl(entry.image, width);
    if (url && !list.includes(url)) list.push(url);
  }
  if (!list.includes(entry.image)) list.push(entry.image);
  return list;
};

const ribbonImageSrc = (entry: RibbonEntry): string =>
  workingSrc.get(entry.id) ?? thumbCandidates(entry)[0];

function loadImage(src: string, timeoutMs = 4000): Promise<boolean> {
  return new Promise((resolve) => {
    const image = new Image();
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      image.onload = null;
      image.onerror = null;
      resolve(ok);
    };
    const timer = window.setTimeout(() => finish(false), timeoutMs);
    image.onload = () => finish(true);
    image.onerror = () => finish(false);
    image.decoding = "async";
    image.fetchPriority = "low";
    image.src = src;
  });
}

/** Preloads one entry along its candidate chain and remembers the URL that worked. */
async function preloadEntry(entry: RibbonEntry): Promise<boolean> {
  for (const candidate of thumbCandidates(entry)) {
    if (await loadImage(candidate)) {
      workingSrc.set(entry.id, candidate);
      return true;
    }
  }
  return false;
}

interface RotatingCategoryCardProps {
  category: CategoryInfo;
  entries: RibbonEntry[];
  activeIndex: number;
  isFading: boolean;
  resolveProduct: (entry: RibbonEntry) => Product;
  onSelect: (categoryName: string) => void;
  onOpenProduct: (product: Product) => void;
}

const RotatingCategoryCardBase: FC<RotatingCategoryCardProps> = ({
  category,
  entries,
  activeIndex,
  isFading,
  resolveProduct,
  onSelect,
  onOpenProduct,
}) => {
  const [, setSrcVersion] = useState(0);
  const [failedId, setFailedId] = useState<string | null>(null);

  const entry = entries.length > 0 ? entries[activeIndex % entries.length] : null;
  const showImage = entry !== null && failedId !== entry.id;
  const discount = Number(entry?.product.discount) || 0;

  const handleClick = () => {
    // The product opened is always the one that belongs to the image on screen.
    if (entry) onOpenProduct(resolveProduct(entry));
    else onSelect(category.name);
  };

  const handleImageError = () => {
    if (!entry) return;
    // Step down the candidate chain (800 -> 400 -> original) before giving up.
    const candidates = thumbCandidates(entry);
    const current = ribbonImageSrc(entry);
    const index = candidates.indexOf(current);
    const next = index >= 0 ? candidates[index + 1] : candidates[candidates.length - 1];
    if (next && next !== current) {
      workingSrc.set(entry.id, next);
      setSrcVersion((version) => version + 1);
      return;
    }
    brokenIds.add(entry.id);
    setFailedId(entry.id);
  };

  return (
    <button
      type="button"
      className="rotatingCategoryCard"
      id={`cat-card-${category.name.toLowerCase().replace(/\s+/g, "-")}`}
      onClick={handleClick}
      title={
        entry
          ? `${entry.product.name} mahsulotini ko'rish`
          : `${category.name} toifasidagi barcha mahsulotlarni ko'rish`
      }
    >
      <div className="catCardMedia">
        {entry && showImage ? (
          <img
            src={ribbonImageSrc(entry)}
            alt={entry.product.name || category.name}
            className={isFading ? "catCardImg fading" : "catCardImg"}
            loading="lazy"
            decoding="async"
            fetchPriority="low"
            onError={handleImageError}
          />
        ) : (
          <div className="catCardFallback">
            <span
              className="catFallbackIcon guli-brand-circle-logo"
              style={{
                width: 40,
                height: 40,
                borderRadius: "50%",
                overflow: "hidden",
                display: "inline-grid",
                placeItems: "center",
              }}
            >
              <img
                src={GULI_LOGO_BASE64}
                alt="Guli Premium"
                style={{ width: "100%", height: "100%", objectFit: "contain" }}
              />
            </span>
          </div>
        )}
        <div className="catCardOverlay" aria-hidden="true" />
        {discount > 0 ? <span className="catLiveDiscount">-{discount}%</span> : null}
      </div>

      <div className="catCardBottom">
        <h3 className="catTitle">{category.name}</h3>

        {entry ? (
          <div className={isFading ? "catLiveMeta fading" : "catLiveMeta"}>
            <span className="catLiveName">{entry.product.name}</span>
            <span className="catLivePriceRow">
              <span className="catLivePrice">
                {Math.round(Number(entry.product.price) || 0).toLocaleString("uz-UZ")} so'm
              </span>
              <span className="catViewProductTag" aria-hidden="true">›</span>
            </span>
          </div>
        ) : (
          <span className="catExplorePrompt">To'plam ›</span>
        )}
      </div>
    </button>
  );
};

export const RotatingCategoryCard = memo(RotatingCategoryCardBase);

interface RotatingCategoriesSectionProps {
  categories: CategoryInfo[];
  /** Optional live catalog snapshot already in memory; used only to prefer fresher product data on tap. */
  products?: Product[];
  onSelectCategory: (categoryName: string) => void;
  onOpenProduct: (product: Product) => void;
  onViewAll: () => void;
}

export const RotatingCategoriesSection: FC<RotatingCategoriesSectionProps> = ({
  categories,
  products,
  onSelectCategory,
  onOpenProduct,
  onViewAll,
}) => {
  const manifest = useCategoryRibbonManifest();

  const displayCategories = useMemo(() => {
    const byName = new Map<string, CategoryInfo>();
    categories
      .filter((category) => category.name !== "Barchasi")
      .forEach((category) => byName.set(normalizeCategory(category.name), category));

    // The bundled/CDN manifest is generated from the full active catalog, so
    // it also supplies dynamic categories that may not appear in page one.
    manifest.items.forEach((entry) => {
      const name = normalizeCategory(entry.category);
      if (name && !byName.has(name)) byName.set(name, { name, icon: "🌸" });
    });

    return Array.from(byName.values());
  }, [categories, manifest]);
  const namesKey = displayCategories.map((c) => c.name).join("|");
  const categoryNames = useMemo(
    () => (namesKey ? namesKey.split("|") : []),
    [namesKey],
  );

  const entriesByCategory = useMemo(
    () => groupRibbonEntries(manifest.items, categoryNames),
    [manifest, categoryNames],
  );
  const hasRotatable = useMemo(
    () => categoryNames.some((name) => (entriesByCategory[name]?.length || 0) > 1),
    [categoryNames, entriesByCategory],
  );

  // Latest values are read through refs so the timer is never restarted by an
  // unrelated parent re-render.
  const namesRef = useRef(categoryNames);
  namesRef.current = categoryNames;
  const entriesRef = useRef(entriesByCategory);
  entriesRef.current = entriesByCategory;
  const productsRef = useRef(products);
  productsRef.current = products;

  const [slotIndices, setSlotIndices] = useState<Record<string, number>>({});
  const slotRef = useRef(slotIndices);
  slotRef.current = slotIndices;
  const [fadingCategory, setFadingCategory] = useState<string | null>(null);
  const cursorRef = useRef(0);
  const sectionRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const isInteractingRef = useRef(false);
  const [isSectionVisible, setIsSectionVisible] = useState(true);
  const [isDocumentVisible, setIsDocumentVisible] = useState(() =>
    typeof document === "undefined" ? true : document.visibilityState === "visible",
  );
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false,
  );

  const resolveProduct = useCallback((entry: RibbonEntry): Product => {
    const live = productsRef.current?.find(
      (product) => String(product.id) === entry.id && product.active !== false,
    );
    return live || entry.product;
  }, []);

  useEffect(() => {
    const node = sectionRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setIsSectionVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([observed]) => setIsSectionVisible(Boolean(observed?.isIntersecting)),
      { rootMargin: "120px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const onVisibilityChange = () => setIsDocumentVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setPrefersReducedMotion(query.matches);
    query.addEventListener?.("change", onChange);
    return () => query.removeEventListener?.("change", onChange);
  }, []);

  useEffect(() => {
    if (!isSectionVisible || !isDocumentVisible || !hasRotatable) {
      setFadingCategory(null);
      return;
    }

    let cancelled = false;
    let busy = false;
    let interactionTimer = 0;
    const timers = new Set<number>();
    const later = (fn: () => void, ms: number) => {
      const id = window.setTimeout(() => {
        timers.delete(id);
        if (!cancelled) fn();
      }, ms);
      timers.add(id);
    };

    const tick = () => {
      later(tick, ROTATION_INTERVAL_MS);
      if (busy || isInteractingRef.current) return;

      const names = namesRef.current;
      const map = entriesRef.current;
      const lengths: Record<string, number> = {};
      for (const name of names) lengths[name] = map[name]?.length || 0;

      // Exactly one category card changes per step, in category order.
      const step = pickNextRotation(names, lengths, slotRef.current, cursorRef.current, (category, index) => {
        const candidate = map[category]?.[index];
        return !candidate || brokenIds.has(candidate.id);
      });
      if (!step) return;
      cursorRef.current = step.nextCursor;

      const entry = map[step.category][step.index];
      busy = true;
      void (async () => {
        // Only the NEXT image is preloaded; the card keeps its current image on failure.
        const loaded = await preloadEntry(entry);
        if (cancelled) return;
        if (!loaded) {
          // A preload timeout/network hiccup is not proof that the asset is
          // permanently broken. Keep it eligible so a later rotation can retry.
          busy = false;
          return;
        }
        // Reduced-motion is an animation preference, not a request to freeze
        // the product feed. Keep rotating and update without fade effects.
        if (prefersReducedMotion) {
          setSlotIndices((previous) => ({ ...previous, [step.category]: step.index }));
          busy = false;
          return;
        }
        setFadingCategory(step.category);
        later(() => {
          setSlotIndices((previous) => ({ ...previous, [step.category]: step.index }));
          later(() => {
            setFadingCategory((current) => (current === step.category ? null : current));
            busy = false;
          }, FADE_IN_MS);
        }, FADE_OUT_MS);
      })();
    };

    const scrollNode = scrollRef.current;
    const pauseDuringInteraction = () => {
      isInteractingRef.current = true;
      window.clearTimeout(interactionTimer);
      interactionTimer = window.setTimeout(() => {
        isInteractingRef.current = false;
      }, 700);
    };
    scrollNode?.addEventListener("scroll", pauseDuringInteraction, { passive: true });
    scrollNode?.addEventListener("touchstart", pauseDuringInteraction, { passive: true });
    scrollNode?.addEventListener("pointerdown", pauseDuringInteraction, { passive: true });

    later(tick, ROTATION_INTERVAL_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(interactionTimer);
      isInteractingRef.current = false;
      scrollNode?.removeEventListener("scroll", pauseDuringInteraction);
      scrollNode?.removeEventListener("touchstart", pauseDuringInteraction);
      scrollNode?.removeEventListener("pointerdown", pauseDuringInteraction);
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
    };
  }, [isSectionVisible, isDocumentVisible, prefersReducedMotion, hasRotatable]);

  return (
    <section
      ref={sectionRef}
      className="section homeCategoriesSection"
      aria-label="Mahsulot toifalari"
    >
      <div className="homeCategoriesCompactAction">
        <span className="categorySectionEyebrow">KOLLEKSIYALAR</span>
        <button
          type="button"
          className="sectionSeeAllBtn"
          onClick={onViewAll}
          id="see-all-categories-btn"
        >
          Barchasi →
        </button>
      </div>

      <div ref={scrollRef} className="categoryScroll rotatingCategoryScroll">
        {displayCategories.map((cat) => (
          <RotatingCategoryCard
            key={cat.name}
            category={cat}
            entries={entriesByCategory[cat.name] || []}
            activeIndex={slotIndices[cat.name] || 0}
            isFading={fadingCategory === cat.name}
            resolveProduct={resolveProduct}
            onSelect={onSelectCategory}
            onOpenProduct={onOpenProduct}
          />
        ))}
      </div>
    </section>
  );
};
