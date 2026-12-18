import { memo, useEffect, useMemo, useRef, useState, type FC } from "react";
import type { Product } from "./ProductImageGallery";
import type { CategoryInfo } from "../utils/categoryUtils";
import {
  buildCategoryShowcaseMap,
  pickNextRotatableCategory,
  type CategoryShowcaseItem,
} from "../utils/categoryShowcase";
import { GULI_LOGO_BASE64 } from "../utils/guliLogoBase64";
import { getCategoryRibbonImageUrl, getResponsivePublicImageSrcSet, getResponsivePublicImageUrl, resolvePublicMediaUrl } from "../utils/resolvePublicMediaUrl";
import "./RotatingCategorySection.css";

export type { CategoryInfo };

// Small, fixed homepage thumbnails. These are public R2 object paths; no
// products/catalog API is needed to paint the category ribbon.
// Every currently active category has a fixed, public R2 thumbnail. These
// URLs are independent of the product/catalog API and are shared by every
// category card so the ribbon always renders the same way.
const STATIC_CATEGORY_RIBBON_IMAGES: Record<string, string> = {
  penyuar: "https://media.gulii.uz/product-images/products/1796710630035-da1b41f90665-1600.webp",
  pinyuar: "https://media.gulii.uz/product-images/products/1796710630035-da1b41f90665-1600.webp",
  pijama: "https://media.gulii.uz/product-images/products/1796315670419-76a14b310a74-1600.webp",
  byusgalter: "https://media.gulii.uz/product-images/products/1788030480935-598d83edb0d9.webp",
  byustgalter: "https://media.gulii.uz/product-images/products/1797269168141-7baefefc39d4-1600.webp",
  mayka: "https://media.gulii.uz/product-images/products/1788033048762-876ebe8095c2.webp",
  tursik: "https://media.gulii.uz/product-images/products/1789519240180-f59a13bbf0e8.webp",
  trusik: "https://media.gulii.uz/product-images/products/1787917780717-d386f7a0a6fa.webp",
  belyo: "https://media.gulii.uz/product-images/products/1797351654102-a8af57a30e25-1600.webp",
  sexylady: "https://media.gulii.uz/product-images/products/1797268093033-af92868f8bdb-1600.webp",
};

const DEFAULT_CATEGORY_RIBBON_IMAGE =
  "https://media.gulii.uz/product-images/products/1796710630035-da1b41f90665-1600.webp";

const normalizeRibbonCategory = (value: string) =>
  value.toLocaleLowerCase("uz-UZ").replace(/[^\\p{L}\\p{N}]/gu, "");

interface RotatingCategoryCardProps {
  category: CategoryInfo;
  items?: CategoryShowcaseItem[];
  products?: Product[];
  activeItemIndex?: number;
  isFading?: boolean;
  onSelect: (categoryName: string) => void;
  onOpenProduct: (product: Product) => void;
}

const RotatingCategoryCardBase: FC<RotatingCategoryCardProps> = ({
  category,
  items,
  products,
  activeItemIndex = 0,
  isFading = false,
  onSelect,
  onOpenProduct,
}) => {
  const resolvedItems = useMemo(() => {
    if (items) return items;
    if (!products?.length) return [];
    return buildCategoryShowcaseMap([category], products)[category.name] || [];
  }, [items, products, category]);

  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  const currentItem =
    resolvedItems.length > 0
      ? resolvedItems[activeItemIndex % resolvedItems.length] || resolvedItems[0]
      : null;
  const ribbonImageUrl = STATIC_CATEGORY_RIBBON_IMAGES[normalizeRibbonCategory(category.name)] || DEFAULT_CATEGORY_RIBBON_IMAGE;

  useEffect(() => {
    setFailedImageUrl(null);
  }, [currentItem?.imageUrl]);

  const handleClickCard = () => {
    if (currentItem?.product) {
      onOpenProduct(currentItem.product);
    } else {
      onSelect(category.name);
    }
  };

  return (
    <button
      type="button"
      className="rotatingCategoryCard"
      id={`cat-card-${category.name.toLowerCase().replace(/\s+/g, "-")}`}
      onClick={handleClickCard}
      title={
        currentItem
          ? `${currentItem.title} mahsulotini ko'rish`
          : `${category.name} toifasidagi barcha mahsulotlarni ko'rish`
      }
    >
      <div className="catCardMedia">
        {ribbonImageUrl && failedImageUrl !== ribbonImageUrl ? (
          <img
            src={currentItem?.imageUrl ? getResponsivePublicImageUrl(currentItem.imageUrl, 400) : getCategoryRibbonImageUrl(ribbonImageUrl)}
            srcSet={currentItem?.imageUrl ? getResponsivePublicImageSrcSet(currentItem.imageUrl) : undefined}
            sizes="92px"
            alt={currentItem?.title || category.name}
            className={isFading ? "catCardImg fading" : "catCardImg"}
            loading="lazy"
            decoding="async"
            onError={(event) => {
              const image = event.currentTarget;
              const rawUrl = String(ribbonImageUrl || "");
              const normalized = resolvePublicMediaUrl(rawUrl);
              const fallbackStage = Number(image.dataset.fallbackStage || 0);
              image.removeAttribute("srcset");
              if (fallbackStage === 0 && normalized) {
                image.dataset.fallbackStage = "1";
                if (image.src !== normalized) {
                  image.src = normalized;
                } else {
                  const retryUrl = new URL(normalized, window.location.href);
                  retryUrl.searchParams.set("__guli_retry", "1");
                  image.src = retryUrl.toString();
                }
                return;
              }
              if (fallbackStage === 1 && normalized) {
                image.dataset.fallbackStage = "2";
                const retryUrl = new URL(normalized);
                retryUrl.searchParams.set("__guli_retry", "1");
                image.src = retryUrl.toString();
                return;
              }
              if (fallbackStage <= 2 && rawUrl && rawUrl !== normalized && image.src !== rawUrl) {
                image.dataset.fallbackStage = "3";
                image.src = rawUrl;
                return;
              }
              setFailedImageUrl(rawUrl);
            }}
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
        {currentItem?.discount && currentItem.discount > 0 ? (
          <span className="catLiveDiscount">-{currentItem.discount}%</span>
        ) : null}
      </div>

      <div className="catCardBottom">
        <h3 className="catTitle">{category.name}</h3>

        {currentItem ? (
          <div className={isFading ? "catLiveMeta fading" : "catLiveMeta"}>
            <span className="catLiveName">{currentItem.title}</span>
            <span className="catLivePriceRow">
              <span className="catLivePrice">
                {Math.round(currentItem.price).toLocaleString("uz-UZ")} so'm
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
  products: Product[];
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
  const displayCategories = useMemo(
    () => categories.filter((c) => c.name !== "Barchasi"),
    [categories],
  );

  const showcaseMap = useMemo(
    () => buildCategoryShowcaseMap(displayCategories, products),
    [displayCategories, products],
  );

  const categoryNames = useMemo(
    () => displayCategories.map((c) => c.name),
    [displayCategories],
  );

  const [slotIndices, setSlotIndices] = useState<Record<string, number>>({});
  const slotIndicesRef = useRef(slotIndices);
  slotIndicesRef.current = slotIndices;
  const [fadingCategory, setFadingCategory] = useState<string | null>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const rotationCursorRef = useRef(0);
  const [isSectionVisible, setIsSectionVisible] = useState(true);
  const [isDocumentVisible, setIsDocumentVisible] = useState(() =>
    typeof document === "undefined" ? true : document.visibilityState === "visible",
  );
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false,
  );

  useEffect(() => {
    const node = sectionRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setIsSectionVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsSectionVisible(Boolean(entry?.isIntersecting));
      },
      { rootMargin: "120px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const onVisibilityChange = () => {
      setIsDocumentVisible(document.visibilityState === "visible");
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setPrefersReducedMotion(mq.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  const hasRotatableCategories = useMemo(
    () => categoryNames.some((name) => (showcaseMap[name]?.length || 0) > 1),
    [categoryNames, showcaseMap],
  );

  useEffect(() => {
    if (!isSectionVisible || !isDocumentVisible || prefersReducedMotion || !hasRotatableCategories) {
      setFadingCategory(null);
      return;
    }

    let fadeTimer: number | undefined;
    const interval = window.setInterval(() => {
      const next = pickNextRotatableCategory(
        categoryNames,
        showcaseMap,
        rotationCursorRef.current,
      );
      if (!next) return;

      rotationCursorRef.current = next.nextCursor;
      const targetName = next.categoryName;
      const categoryItems = showcaseMap[targetName] || [];
      const itemCount = categoryItems.length;
      if (itemCount <= 1) return;

      const nextIndex = ((slotIndicesRef.current[targetName] || 0) + 1) % itemCount;
      const nextUrl = resolvePublicMediaUrl(categoryItems[nextIndex]?.imageUrl || "");
      if (!nextUrl) {
        setSlotIndices((prev) => ({ ...prev, [targetName]: nextIndex }));
        return;
      }

      setFadingCategory(targetName);
      const preload = new Image();
      preload.decoding = "async";
      const commitRotation = () => {
        setSlotIndices((prev) => ({ ...prev, [targetName]: nextIndex }));
        fadeTimer = window.setTimeout(() => {
          setFadingCategory((current) => (current === targetName ? null : current));
        }, 170);
      };
      preload.onload = commitRotation;
      preload.onerror = commitRotation;
      preload.src = nextUrl;
    }, 2600);

    return () => {
      window.clearInterval(interval);
      if (fadeTimer !== undefined) window.clearTimeout(fadeTimer);
    };
  }, [
    isSectionVisible,
    isDocumentVisible,
    prefersReducedMotion,
    hasRotatableCategories,
    categoryNames,
    showcaseMap,
  ]);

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
            items={showcaseMap[cat.name] || []}
            activeItemIndex={slotIndices[cat.name] || 0}
            isFading={fadingCategory === cat.name}
            onSelect={onSelectCategory}
            onOpenProduct={onOpenProduct}
          />
        ))}
      </div>
    </section>
  );
};
