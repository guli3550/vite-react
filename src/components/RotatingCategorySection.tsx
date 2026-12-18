import { memo, useCallback, useEffect, useMemo, useRef, useState, type FC } from "react";
import type { Product } from "./ProductImageGallery";
import type { CategoryInfo } from "../utils/categoryUtils";
import { GULI_LOGO_BASE64 } from "../utils/guliLogoBase64";
import { getResponsivePublicImageUrl } from "../utils/resolvePublicMediaUrl";
import { useCategoryRibbonManifest } from "../utils/categoryRibbon.ts";
import {
  groupRibbonEntries,
  pickNextReveal,
  pickNextRotation,
  type RibbonEntry,
} from "../utils/categoryRibbonCore.ts";
import "./RotatingCategorySection.css";

export type { CategoryInfo };

const STEP_INTERVAL_MS = 3000;
const FADE_OUT_MS = 160;
const FADE_IN_MS = 60;

/** Per-entry image URL that is known to load (400px variant or the original). */
const workingSrc = new Map<string, string>();
/** Entries whose image failed to load; they are skipped by the rotation. */
const brokenIds = new Set<string>();

const thumbCandidates = (entry: RibbonEntry): string[] => {
  const thumb = getResponsivePublicImageUrl(entry.image, 400);
  return thumb && thumb !== entry.image ? [thumb, entry.image] : [entry.image];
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
    image.src = src;
  });
}

/** Preloads one entry (thumb first, then original) and remembers the URL that worked. */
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
  revealed: boolean;
  activeIndex: number;
  isFading: boolean;
  resolveProduct: (entry: RibbonEntry) => Product;
  onSelect: (categoryName: string) => void;
  onOpenProduct: (product: Product) => void;
}

const RotatingCategoryCardBase: FC<RotatingCategoryCardProps> = ({
  category,
  entries,
  revealed,
  activeIndex,
  isFading,
  resolveProduct,
  onSelect,
  onOpenProduct,
}) => {
  const [, setSrcVersion] = useState(0);
  const [failedId, setFailedId] = useState<string | null>(null);

  // Until its turn in the staged reveal a card shows the branded placeholder.
  const entry = revealed && entries.length > 0 ? entries[activeIndex % entries.length] : null;
  const showImage = entry !== null && failedId !== entry.id;
  const discount = Number(entry?.product.discount) || 0;

  const handleClick = () => {
    // The product opened is always the one that belongs to the image on screen.
    if (entry) onOpenProduct(resolveProduct(entry));
    else onSelect(category.name);
  };

  const handleImageError = () => {
    if (!entry) return;
    if (ribbonImageSrc(entry) !== entry.image) {
      workingSrc.set(entry.id, entry.image);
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

  const displayCategories = useMemo(
    () => categories.filter((c) => c.name !== "Barchasi"),
    [categories],
  );
  const namesKey = displayCategories.map((c) => c.name).join("|");
  const categoryNames = useMemo(
    () => (namesKey ? namesKey.split("|") : []),
    [namesKey],
  );

  const entriesByCategory = useMemo(
    () => groupRibbonEntries(manifest.items, categoryNames),
    [manifest, categoryNames],
  );
  const hasAnyEntries = useMemo(
    () => categoryNames.some((name) => (entriesByCategory[name]?.length || 0) > 0),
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
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const revealedRef = useRef(revealed);
  revealedRef.current = revealed;
  const [fadingCategory, setFadingCategory] = useState<string | null>(null);
  const cursorRef = useRef(0);
  const sectionRef = useRef<HTMLElement>(null);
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
    if (!isSectionVisible || !isDocumentVisible || prefersReducedMotion || !hasAnyEntries) {
      setFadingCategory(null);
      return;
    }

    let cancelled = false;
    let busy = false;
    const timers = new Set<number>();
    const later = (fn: () => void, ms: number) => {
      const id = window.setTimeout(() => {
        timers.delete(id);
        if (!cancelled) fn();
      }, ms);
      timers.add(id);
    };

    const lengthsOf = (names: string[], map: Record<string, RibbonEntry[]>) => {
      const lengths: Record<string, number> = {};
      for (const name of names) lengths[name] = map[name]?.length || 0;
      return lengths;
    };

    const tick = () => {
      later(tick, STEP_INTERVAL_MS);
      if (busy) return;

      const names = namesRef.current;
      const map = entriesRef.current;
      const lengths = lengthsOf(names, map);

      // Phase 1 - staged reveal: one category per step, in order, first image.
      const toReveal = pickNextReveal(names, lengths, revealedRef.current);
      if (toReveal) {
        const list = map[toReveal];
        const entry = list[(slotRef.current[toReveal] || 0) % list.length];
        busy = true;
        void (async () => {
          const loaded = await preloadEntry(entry);
          if (cancelled) return;
          if (!loaded) brokenIds.add(entry.id);
          // Mount the image faded, then let it fade in.
          setFadingCategory(toReveal);
          setRevealed((previous) => ({ ...previous, [toReveal]: true }));
          later(() => {
            setFadingCategory((current) => (current === toReveal ? null : current));
            busy = false;
          }, FADE_IN_MS);
        })();
        return;
      }

      // Phase 2 - rotation: one category per step, next image; wraps around.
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
          brokenIds.add(entry.id);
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

    // The first card is revealed immediately; every following step is 3 s apart.
    const pendingReveal = pickNextReveal(
      namesRef.current,
      lengthsOf(namesRef.current, entriesRef.current),
      revealedRef.current,
    );
    later(tick, pendingReveal && Object.keys(revealedRef.current).length === 0 ? 0 : STEP_INTERVAL_MS);

    return () => {
      cancelled = true;
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
    };
  }, [isSectionVisible, isDocumentVisible, prefersReducedMotion, hasAnyEntries]);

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

      <div className="categoryScroll rotatingCategoryScroll">
        {displayCategories.map((cat) => (
          <RotatingCategoryCard
            key={cat.name}
            category={cat}
            entries={entriesByCategory[cat.name] || []}
            revealed={prefersReducedMotion || Boolean(revealed[cat.name])}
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
