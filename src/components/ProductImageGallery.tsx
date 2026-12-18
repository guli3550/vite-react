import { useEffect, useMemo, useState, useRef, type TouchEvent, type FC } from "react";
import { getResponsivePublicImageSrcSet, getResponsivePublicImageUrl, resolvePublicMediaUrl } from "../utils/resolvePublicMediaUrl";

export interface Product {
  id: number;
  product_code?: string;
  name: string;
  category: string;
  price: number;
  oldPrice?: number;
  image: string;
  images?: string[];
  description: string;
  sizes: string[];
  colors: string[];
  rating: number;
  reviews: number;
  stock: number;
  featured?: boolean;
  active?: boolean;
  sort_order?: number;
  discount?: number;
}

interface GalleryProps {
  product: Product;
  detail?: boolean;
  onOpen?: () => void;
}

const placeholder = (name = "GULI") =>
  `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000"><rect width="800" height="1000" fill="#f6e8eb"/><text x="400" y="500" text-anchor="middle" font-family="Arial" font-size="42" fill="#b95a70">${name.slice(
      0,
      18
    )}</text></svg>`
  )}`;

const formatImageUrl = (url: string) => {
  url = resolvePublicMediaUrl(url);
  if (!url) return "";
  try {
    const u = new URL(url);
    if (u.hostname.includes("images.unsplash.com")) {
      u.searchParams.set("auto", "format");
      u.searchParams.set("fit", "crop");
      u.searchParams.set("w", "900");
      u.searchParams.set("q", "78");
    }
    return u.toString();
  } catch {
    return url;
  }
};

// Katalog kartalari uchun oldindan yuklash masofasi: tez tarmoqda uzoqroq,
// sekin yoki traffic-saver tarmoqda qisqaroq (kanalni keraksiz band qilmaslik uchun).
const getPreloadRootMargin = () => {
  try {
    const connection = (navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }).connection;
    const type = connection?.effectiveType;
    if (connection?.saveData || type === "slow-2g" || type === "2g") return "300px 0px";
    if (type === "3g") return "600px 0px";
  } catch {}
  return "900px 0px";
};

// <img sizes> va preload bir xil bo'lishi shart: aks holda brauzer boshqa variantni tanlab,
// bir xil rasmni ikki marta yuklaydi.
const DETAIL_IMAGE_SIZES = "(max-width: 768px) 100vw, 800px";
const CARD_IMAGE_SIZES = "(max-width: 768px) 50vw, 400px";

export const ProductImageGallery: FC<GalleryProps> = ({ product, detail = false, onOpen }) => {
  const [index, setIndex] = useState(0);
  const [dragX, setDragX] = useState(0);
  const [isAnimating, setIsAnimating] = useState(false);
  const preloadedImagesRef = useRef<Set<string>>(new Set());
  const galleryRootRef = useRef<HTMLDivElement>(null);
  const [isNearViewport, setIsNearViewport] = useState(detail);

  // Extract all available valid images
  const imageList = useMemo(() => {
    const rawList = [product.image, ...(product.images || [])]
      .map((value) => String(value || "").trim())
      .filter(Boolean);
    const seen = new Set<string>();
    return rawList.filter((rawUrl) => {
      const normalized = formatImageUrl(rawUrl);
      if (!normalized || seen.has(normalized)) return false;
      seen.add(normalized);
      return true;
    });
  }, [product.image, product.images]);

  // Karta viewportga yaqinlashganda rasmlarni oldindan faollashtiramiz.
  // Faollashgandan keyin holatni saqlaymiz: yuqoriga qaytganda lazy loading qayta kutmasin.
  useEffect(() => {
    if (detail) {
      setIsNearViewport(true);
      return;
    }
    if (isNearViewport) return;
    const target = galleryRootRef.current;
    if (!target || typeof IntersectionObserver === "undefined") {
      setIsNearViewport(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setIsNearViewport(true);
        observer.disconnect();
      }
    }, { rootMargin: getPreloadRootMargin() });
    observer.observe(target);
    return () => observer.disconnect();
  }, [detail, isNearViewport]);

  // Faqat mahsulot tafsiloti ochilganda galereyani preload qilamiz.
  // Katalog kartalarida barcha qo'shimcha rasmlarni oldindan yuklamaymiz.
  // Preload ko'rinadigan <img> bilan aynan bir xil variantni (src + srcset + sizes) so'raydi,
  // shunda asl 1600px fayl qo'shimcha yuklanmaydi va keshdan qayta ishlatiladi.
  useEffect(() => {
    if (!detail || imageList.length <= 1) return;

    imageList.forEach((url) => {
      const normalized = formatImageUrl(url);
      if (!normalized) return;
      const src = getResponsivePublicImageUrl(normalized, 800) || normalized;
      if (preloadedImagesRef.current.has(src)) return;
      preloadedImagesRef.current.add(src);

      const image = new Image();
      image.decoding = "async";
      image.sizes = DETAIL_IMAGE_SIZES;
      const srcSet = getResponsivePublicImageSrcSet(normalized);
      if (srcSet) image.srcset = srcSet;
      image.onerror = () => {
        preloadedImagesRef.current.delete(src);
      };
      image.src = src;
    });
  }, [detail, imageList]);

  const touchStartX = useRef<number>(0);
  const touchStartY = useRef<number>(0);
  const touchStartTime = useRef<number>(0);
  const isDragging = useRef<boolean>(false);
  const didSwipe = useRef<boolean>(false);

  const prevImage = (e?: React.MouseEvent | React.TouchEvent) => {
    e?.stopPropagation();
    if (imageList.length <= 1 || isAnimating) return;
    setIndex((prev) => (prev - 1 + imageList.length) % imageList.length);
    setDragX(0);
    try {
      window.Telegram?.WebApp?.HapticFeedback?.impactOccurred?.("light");
    } catch {}
  };

  const nextImage = (e?: React.MouseEvent | React.TouchEvent) => {
    e?.stopPropagation();
    if (imageList.length <= 1 || isAnimating) return;
    setIndex((prev) => (prev + 1) % imageList.length);
    setDragX(0);
    try {
      window.Telegram?.WebApp?.HapticFeedback?.impactOccurred?.("light");
    } catch {}
  };

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    // Only stop propagation when gallery itself has multiple images to swipe
    if (!detail || imageList.length > 1) {
      e.stopPropagation();
    }
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
    touchStartTime.current = Date.now();
    isDragging.current = true;
    didSwipe.current = false;
    setDragX(0);
  };

  const handleTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    if (!isDragging.current || (detail && imageList.length <= 1)) return;
    const diffX = e.touches[0].clientX - touchStartX.current;
    const diffY = e.touches[0].clientY - touchStartY.current;
    if (Math.abs(diffX) > 10 && Math.abs(diffX) > Math.abs(diffY)) {
      e.stopPropagation();
      didSwipe.current = true;
      setDragX(diffX);
    }
  };

  const handleTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    if (!isDragging.current) return;
    isDragging.current = false;
    if (!detail || imageList.length > 1) {
      e.stopPropagation();
    }

    const endX = e.changedTouches[0].clientX;
    const endY = e.changedTouches[0].clientY;
    const diffX = endX - touchStartX.current;
    const diffY = endY - touchStartY.current;
    const timeTaken = Date.now() - touchStartTime.current;

    // Minimum swipe displacement
    const velocity = Math.abs(diffX) / Math.max(timeTaken, 1);
    const shouldSwipe =
      imageList.length > 1 &&
      Math.abs(diffX) >= 45 &&
      Math.abs(diffX) > Math.abs(diffY) * 1.15 &&
      (timeTaken < 800 || velocity > 0.35);
    if (shouldSwipe && !isAnimating) {
      setIsAnimating(true);
      setDragX(diffX < 0 ? -window.innerWidth : window.innerWidth);
      window.setTimeout(() => {
        setIndex((prev) => diffX < 0 ? (prev + 1) % imageList.length : (prev - 1 + imageList.length) % imageList.length);
        setDragX(0);
        setIsAnimating(false);
      }, 220);
    } else {
      setDragX(0);
      if (!didSwipe.current && Math.abs(diffX) < 10 && Math.abs(diffY) < 10 && onOpen && !detail) onOpen();
    }
  };

  return (
    <div
      ref={galleryRootRef}
      className={`productGallerySwipe ${detail ? "detailGallery" : "cardGallery"}`}
      data-multi-image={imageList.length > 1 ? "true" : "false"}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      <div className="galleryImageContainer">
        <div
          className="gallerySwipeTrack"
          style={{
            transform: `translateX(calc(-100% + ${dragX}px))`,
            transition: isAnimating ? "transform 220ms cubic-bezier(.22,.61,.36,1)" : "none",
          }}
        >
          {[
            imageList.length > 1 ? imageList[(index - 1 + imageList.length) % imageList.length] : imageList[index],
            imageList[index],
            imageList.length > 1 ? imageList[(index + 1) % imageList.length] : imageList[index],
          ].map((url, slot) => {
            const rawUrl = String(url || "").trim();
            const normalized = formatImageUrl(rawUrl);
            const imageWidth = detail ? 800 : 400;
            const optimizedSrc = getResponsivePublicImageUrl(normalized, imageWidth as 400 | 800);
            const srcSet = getResponsivePublicImageSrcSet(normalized);
            // Ko'rinib turgan rasm (slot 1) birinchi yuklanadi; qo'shni (prev/next) slaydlar
            // katalog kartasida lazy + past ustuvorlik bilan yuklanadi.
            const isVisibleSlot = slot === 1;
            return (
              <img
                key={`${product.id}-${slot}-${url}`}
                src={isNearViewport ? (optimizedSrc || normalized || placeholder(product.name)) : placeholder(product.name)}
                srcSet={isNearViewport ? srcSet : undefined}
                sizes={detail ? DETAIL_IMAGE_SIZES : CARD_IMAGE_SIZES}
                alt={`${product.name} - rasm ${index + 1}`}
                loading={detail || (isNearViewport && isVisibleSlot) ? "eager" : "lazy"}
                fetchPriority={detail ? "high" : isVisibleSlot ? "auto" : "low"}
                decoding="async"
                draggable={false}
                onError={(event) => {
                  const image = event.currentTarget;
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
                  image.onerror = null;
                  image.src = placeholder(product.name);
                }}
                className="galleryMainImg gallerySwipeSlide"
              />
            );
          })}
        </div>

        {/* Multiple images indicator & dots */}
        {imageList.length > 1 && (
          <>
            {/* Left & Right quick buttons in detail view */}
            {detail && (
              <>
                <button
                  type="button"
                  className="galleryArrowBtn left"
                  onClick={prevImage}
                  aria-label="Oldingi rasm"
                >
                  ‹
                </button>
                <button
                  type="button"
                  className="galleryArrowBtn right"
                  onClick={nextImage}
                  aria-label="Keyingi rasm"
                >
                  ›
                </button>
              </>
            )}



            {/* Counter badge (e.g. 1/3) in detail view */}
            {detail && (
              <div className="galleryCounter">
                {index + 1} / {imageList.length}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
