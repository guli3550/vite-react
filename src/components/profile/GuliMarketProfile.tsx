import React, { useState, useEffect, useMemo, useRef, useLayoutEffect } from "react";
import type { Product } from "../ProductImageGallery";
import type { ReelItem } from "../../types/reels";
import type { VideoAd } from "../../types/videoAd";
import { loadReelsFromStorage } from "../../data/demoReels";
import { fetchPublicReels, loadCachedPublicReels, saveCachedPublicReels } from "../../lib/reelsApi";
import { buildApiUrl } from "../../lib/apiOrigin";
import { getSocialLinks } from "../../utils/socialLinks";
import { GULI_LOGO_BASE64 } from "../../utils/guliLogoBase64";
import { copyToClipboard } from "../../utils/clipboard";
import { PromosModal, DeliveryTermsModal } from "../ProfileExtraModals";
import { FullscreenVideoAdModal } from "../videoAds/FullscreenVideoAdModal";
import { SocialPromoSection } from "../socialPromo/SocialPromoSection";
import "./GuliMarketProfile.css";
import { getCategoryRibbonImageUrl, resolvePublicMediaUrl } from "../../utils/resolvePublicMediaUrl";
import { BUNDLED_PROFILE_PRODUCTS_MANIFEST } from "../../data/profileProductsManifest";

interface GuliMarketProfileProps {
  onBack: () => void;
  products: Product[];
  onOpenProduct: (product: Product, productList?: Product[]) => void;
  onHydrateProduct?: (product: Product) => void;
  onNavigateToCatalog: (category?: string) => void;
  onSelectReel: (reelId: string) => void;
  onOpenChat: () => void;
  onShowToast: (message: string) => void;
  initialTab?: "tovarlar" | "reels" | "reklamalar";
  isUserAuthenticated?: boolean;
  onOpenAuthModal?: () => void;
}

const FOLLOW_STORAGE_KEY = "guli_market_followed";

const ReelProfileCover: React.FC<{ reel: ReelItem; eager?: boolean }> = ({ reel, eager = false }) => {
  const [posterFailed, setPosterFailed] = useState(false);
  const posterUrl = reel.posterUrl ? resolvePublicMediaUrl(reel.posterUrl) : "";

  // Profile tiles are image-only: never create video elements or video decoders here.
  if (!posterUrl || posterFailed) {
    return <div className="brandProfileReelCoverPlaceholder" aria-hidden="true" />;
  }

  return (
    <img
      src={posterUrl}
      alt={reel.caption}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      fetchPriority={eager ? "high" : "low"}
      className="brandProfileReelPoster"
      onError={() => setPosterFailed(true)}
    />
  );
};

export const GuliMarketProfile: React.FC<GuliMarketProfileProps> = ({
  onBack,
  products,
  onOpenProduct,
  onHydrateProduct,
  onSelectReel,
  onOpenChat,
  onShowToast,
  initialTab = "tovarlar",
  isUserAuthenticated = false,
  onOpenAuthModal,
}) => {
  const [activeTab, setActiveTab] = useState<"tovarlar" | "reels" | "reklamalar">(initialTab);

  // Instagram-style horizontal album: neighboring tabs follow the finger and snap into place.
  const tabSwipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const [tabDragOffset, setTabDragOffset] = useState(0);
  const [profileBackDragOffset, setProfileBackDragOffset] = useState(0);
  const [isLeavingProfile, setIsLeavingProfile] = useState(false);
  const profileTabs = ["tovarlar", "reels", "reklamalar"] as const;
  const activeTabIndex = profileTabs.indexOf(activeTab);

  // Instagram-like scroll handoff:
  // - first visit / non-bottom destination inherits the current feed's scroll offset;
  // - a destination that was already scrolled to its own bottom resumes at that bottom.
  const tabScrollPositionsRef = useRef<Record<(typeof profileTabs)[number], number>>({
    tovarlar: 0,
    reels: 0,
    reklamalar: 0,
  });
  const visitedTabsRef = useRef<Record<(typeof profileTabs)[number], boolean>>({
    tovarlar: initialTab === "tovarlar",
    reels: initialTab === "reels",
    reklamalar: initialTab === "reklamalar",
  });
  const tabPanelRefs = useRef<Record<(typeof profileTabs)[number], HTMLElement | null>>({
    tovarlar: null,
    reels: null,
    reklamalar: null,
  });
  const tabTrackRef = useRef<HTMLDivElement | null>(null);
  const previousActiveTabRef = useRef(activeTab);

  // The horizontal track must follow the selected feed's real content height.
  // Otherwise the tallest (usually Reels) panel stretches Tovar/Reklama and
  // leaves a long, empty scroll area below their last tile.
  useLayoutEffect(() => {
    const track = tabTrackRef.current;
    const panel = tabPanelRefs.current[activeTab];
    if (!track || !panel) return;

    let frame = 0;
    const syncActivePanelHeight = () => {
      // scrollHeight captures the full grid even when a flex track previously
      // had a taller neighboring panel. offsetHeight is a fallback for empty states.
      const height = Math.ceil(Math.max(panel.scrollHeight, panel.offsetHeight));
      if (height > 0) track.style.height = `${height}px`;
    };
    const scheduleSync = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(syncActivePanelHeight);
    };

    syncActivePanelHeight();
    scheduleSync();
    window.addEventListener("resize", scheduleSync, { passive: true });

    // Observe both the section and its actual content grid. This catches async
    // list hydration, image sizing, and automatic product batch appends.
    const observer = typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(scheduleSync)
      : null;
    observer?.observe(panel);
    Array.from(panel.children).forEach((child) => observer?.observe(child));

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", scheduleSync);
      observer?.disconnect();
    };
  }, [activeTab]);

  const getTabMaxScrollY = (tab: (typeof profileTabs)[number]) => {
    const panel = tabPanelRefs.current[tab];
    if (!panel) return Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const panelBottomInDocument = window.scrollY + panel.getBoundingClientRect().bottom;
    // Keep the fixed bottom navigation / safe area clear.
    const visibleBottom = window.innerHeight - 90;
    return Math.max(0, panelBottomInDocument - visibleBottom);
  };

  useEffect(() => {
    const handleScroll = () => {
      tabScrollPositionsRef.current[activeTab] = window.scrollY;
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [activeTab]);

  useEffect(() => {
    const previousTab = previousActiveTabRef.current;
    if (previousTab === activeTab) return;

    const sourceY = window.scrollY;
    tabScrollPositionsRef.current[previousTab] = sourceY;
    previousActiveTabRef.current = activeTab;

    const destinationWasVisited = visitedTabsRef.current[activeTab];
    const savedDestinationY = tabScrollPositionsRef.current[activeTab] || 0;
    const destinationMaxY = getTabMaxScrollY(activeTab);
    const sourceIsAtProfileTop = sourceY <= 8;
    const destinationWasAtBottom =
      !sourceIsAtProfileTop &&
      destinationWasVisited &&
      savedDestinationY >= Math.max(0, destinationMaxY - 80);

    // Match the source feed's current position unless this destination has a
    // previously reached bottom position that should be restored.
    const requestedY = destinationWasAtBottom ? savedDestinationY : sourceY;
    const targetY = Math.min(requestedY, destinationMaxY);
    visitedTabsRef.current[activeTab] = true;

    requestAnimationFrame(() => {
      window.scrollTo({ top: targetY, behavior: "instant" });
      tabScrollPositionsRef.current[activeTab] = targetY;
    });
  }, [activeTab]);

  const handleTabSwipeStart = (event: React.TouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0];
    if (touch) {
      tabSwipeStartRef.current = { x: touch.clientX, y: touch.clientY };
      setTabDragOffset(0);
    }
  };
  const handleTabSwipeMove = (event: React.TouchEvent<HTMLDivElement>) => {
    const start = tabSwipeStartRef.current;
    const touch = event.touches[0];
    if (!start || !touch) return;
    const deltaX = touch.clientX - start.x;
    const deltaY = touch.clientY - start.y;
    if (Math.abs(deltaX) > Math.abs(deltaY) * 1.15) {
      // On the first tab, drag the entire profile toward its actual previous page.
      if (activeTabIndex === 0 && deltaX > 0) {
        setTabDragOffset(0);
        setProfileBackDragOffset(deltaX * 0.72);
        return;
      }
      setProfileBackDragOffset(0);
      // Add gentle resistance at the final tab instead of exposing blank space.
      const atEdge = activeTabIndex === profileTabs.length - 1 && deltaX < 0;
      setTabDragOffset(atEdge ? deltaX * 0.28 : deltaX);
    }
  };
  const handleTabSwipeEnd = (event: React.TouchEvent<HTMLDivElement>) => {
    const start = tabSwipeStartRef.current;
    tabSwipeStartRef.current = null;
    const touch = event.changedTouches[0];
    if (!start || !touch) {
      setTabDragOffset(0);
      return;
    }

    const deltaX = touch.clientX - start.x;
    const deltaY = touch.clientY - start.y;
    if (Math.abs(deltaX) >= 56 && Math.abs(deltaX) > Math.abs(deltaY) * 1.15) {
      if (activeTabIndex === 0 && deltaX > 0) {
        setIsLeavingProfile(true);
        setProfileBackDragOffset(window.innerWidth);
        window.setTimeout(() => onBack(), 240);
        setTabDragOffset(0);
        return;
      }
      const nextIndex = deltaX < 0
        ? Math.min(profileTabs.length - 1, activeTabIndex + 1)
        : Math.max(0, activeTabIndex - 1);
      setActiveTab(profileTabs[nextIndex]);
    }
    setTabDragOffset(0);
    setProfileBackDragOffset(0);
  };
  const [reels, setReels] = useState<ReelItem[]>([]);
  const [videoAds, setVideoAds] = useState<VideoAd[]>([]);
  const [profileManifestProducts, setProfileManifestProducts] = useState<Array<{
    id: string; category: string; image: string; price: number; featured: boolean; sortOrder: number;
  }> | null>(() => Array.isArray(BUNDLED_PROFILE_PRODUCTS_MANIFEST.items)
    ? [...BUNDLED_PROFILE_PRODUCTS_MANIFEST.items]
    : null);
  const [selectedAdForModal, setSelectedAdForModal] = useState<VideoAd | null>(null);

  // Registered users count for real subscriber stat
  const [registeredUsersCount, setRegisteredUsersCount] = useState<number>(() => {
    try {
      const stored = localStorage.getItem("guli_registered_users_count");
      return stored ? Number(stored) : 0;
    } catch {
      return 0;
    }
  });

  // Fetch real registered users count from system
  useEffect(() => {
    fetch(buildApiUrl("/api/registered-users-count"))
      .then((r) => r.json())
      .then((j) => {
        if (j.success && typeof j.count === "number") {
          setRegisteredUsersCount(j.count);
          try {
            localStorage.setItem("guli_registered_users_count", String(j.count));
          } catch {}
        }
      })
      .catch(() => {});
  }, []);

  // Filter within Tovarlar tab (e.g. from highlights)
  const [selectedHighlightCategory, setSelectedHighlightCategory] = useState<string>("Barchasi");
  const [visibleProductCount, setVisibleProductCount] = useState<number>(24);
  const productLoadSentinelRef = useRef<HTMLDivElement | null>(null);

  // Modals for highlights
  const [isPromosOpen, setIsPromosOpen] = useState(false);
  const [isDeliveryOpen, setIsDeliveryOpen] = useState(false);

  // Theme check
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return document.documentElement.getAttribute("data-theme") === "dark";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const observer = new MutationObserver(() => {
      setIsDark(document.documentElement.getAttribute("data-theme") === "dark");
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);

  // Follower system: Real user follow toggle + registered user count
  const [isFollowed, setIsFollowed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(FOLLOW_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });

  const socialLinks = useMemo(() => getSocialLinks(), []);

  // Load active real published reels from cache & public API
  useEffect(() => {
    let isMounted = true;

    // 1. Initial cached or stored reels display
    try {
      const cached = loadCachedPublicReels();
      if (cached.length > 0) {
        setReels(cached);
      } else {
        const demo = loadReelsFromStorage().filter((r) => r.status === "active");
        setReels(demo);
      }
    } catch (e) {
      console.warn("[GuliProfile] Error loading cached reels:", e);
    }

    // 2. Fetch fresh real public reels from server/API
    fetchPublicReels()
      .then((data) => {
        if (!isMounted) return;
        if (Array.isArray(data) && data.length > 0) {
          const active = data.filter((r) => r && r.status === "active");
          setReels(active);
          saveCachedPublicReels(active);
        }
      })
      .catch((err) => {
        console.warn("[GuliProfile] Error fetching fresh public reels:", err);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Load video ads from local cache or API
  useEffect(() => {
    try {
      const raw = localStorage.getItem("guli_video_ads");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setVideoAds(parsed.filter((ad) => ad && ad.is_active !== false));
        }
      }
    } catch {}

    // Also fetch fresh active video ads
    fetch(buildApiUrl("/api/video-ads?placement=all"))
      .then((r) => r.json())
      .then((j) => {
        if (j.success && Array.isArray(j.data)) {
          setVideoAds(j.data.filter((ad: VideoAd) => ad && ad.is_active !== false));
        }
      })
      .catch(() => {});
  }, []);

  // Product tiles are sourced from a small static manifest on the R2 media CDN.
  // No product-list API request is needed to paint this profile grid.
  useEffect(() => {
    let cancelled = false;
    const cacheKey = "guli_profile_products_manifest_v1";
    try {
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed?.version === 1 && Array.isArray(parsed.items)) setProfileManifestProducts(parsed.items);
      }
    } catch {}

    fetch("https://media.gulii.uz/product-images/manifests/profile-products.v1.json", {
      headers: { Accept: "application/json" },
      credentials: "omit",
    })
      .then((response) => response.ok ? response.json() : null)
      .then((manifest) => {
        if (cancelled || !manifest || manifest.version !== 1 || !Array.isArray(manifest.items)) return;
        const items = manifest.items.filter((item: any) =>
          item && typeof item.id === "string" &&
          typeof item.image === "string" &&
          item.image.startsWith("https://media.gulii.uz/product-images/") &&
          typeof item.category === "string"
        );
        setProfileManifestProducts(items);
        try { localStorage.setItem(cacheKey, JSON.stringify({ version: 1, items })); } catch {}
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const manifestProductRows = useMemo(() => {
    if (!profileManifestProducts) return null;
    return profileManifestProducts.map((item) => ({
      // Preserve the database ID exactly. Supabase IDs may be UUID strings;
      // Number(UUID) becomes NaN and breaks the product-detail request.
      id: item.id as unknown as number,
      name: "",
      category: item.category,
      price: Number(item.price || 0),
      image: item.image,
      images: [item.image],
      description: "",
      sizes: [],
      colors: [],
      rating: 0,
      reviews: 0,
      stock: 0,
      featured: Boolean(item.featured),
      active: true,
      sort_order: Number(item.sortOrder || 0),
    } as Product));
  }, [profileManifestProducts]);

  // Manifest data is independent of the currently selected catalog category.
  const activeProducts = useMemo(() => {
    const source = manifestProductRows ?? products;
    return source.filter((p) => p && p.active !== false);
  }, [manifestProductRows, products]);

  const handleOpenProfileProduct = (product: Product, list: Product[]) => {
    // Open from the in-memory catalog immediately. The profile manifest contains
    // only the fields needed to paint a tile, so it is a lightweight instant shell.
    const cachedProduct = products.find((item) => String(item.id) === String(product.id));
    const initialProduct = cachedProduct || {
      ...product,
      name: product.name || "Mahsulot yuklanmoqda…",
      description: product.description || "Mahsulot ma’lumotlari yuklanmoqda…",
      sizes: product.sizes || [],
      colors: product.colors || [],
      rating: product.rating || 0,
      reviews: product.reviews || 0,
      stock: product.stock || 0,
    };
    onOpenProduct(initialProduct, list);

    // A full catalog record needs no blocking request. For manifest-only tiles,
    // hydrate the already-open detail view in the background.
    if (cachedProduct) return;

    void (async () => {
      try {
        const response = await fetch(buildApiUrl(`/api/products/${encodeURIComponent(String(product.id))}`), {
          headers: { Accept: "application/json" },
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const payload = await response.json();
        if (payload?.success && payload.data) {
          onHydrateProduct?.(payload.data as Product);
          return;
        }
        throw new Error("Invalid product detail response");
      } catch (error) {
        console.warn("[GuliProfile] Background product detail fetch failed:", error);
        onShowToast("Mahsulotning qo‘shimcha ma’lumotlari yuklanmadi. Internetni tekshiring.");
      }
    })();
  };

  // Filtered products for Tovarlar tab
  const displayedProducts = useMemo(() => {
    if (selectedHighlightCategory === "Barchasi") {
      return activeProducts;
    }
    if (selectedHighlightCategory === "Yangi") {
      return activeProducts.filter((p) => p.featured || p.id % 2 === 0);
    }
    return activeProducts.filter((p) => {
      const cat = String(p.category || "").toLowerCase();
      const target = selectedHighlightCategory.toLowerCase();
      return cat.includes(target) || target.includes(cat);
    });
  }, [activeProducts, selectedHighlightCategory]);

  // Automatically append the next product batch before the shopper reaches the end.
  useEffect(() => {
    if (activeTab !== "tovarlar" || visibleProductCount >= displayedProducts.length) return;
    const sentinel = productLoadSentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setVisibleProductCount((count) => Math.min(count + 24, displayedProducts.length));
      }
    }, { root: null, rootMargin: "1200px 0px", threshold: 0 });

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [activeTab, visibleProductCount, displayedProducts.length, selectedHighlightCategory]);

  // Real follower count based on registered users count + user follow state
  const followersCount = useMemo(() => {
    const base = Math.max(0, registeredUsersCount);
    return isFollowed ? base + 1 : base;
  }, [registeredUsersCount, isFollowed]);

  const handleToggleFollow = () => {
    try {
      window.Telegram?.WebApp?.HapticFeedback?.impactOccurred?.("medium");
    } catch {}

    // Requirement: Unregistered users clicking red follow button triggers registration modal
    if (!isUserAuthenticated) {
      if (onOpenAuthModal) {
        onOpenAuthModal();
      } else if (typeof (window as any).openGuliCustomerAuthModal === "function") {
        (window as any).openGuliCustomerAuthModal("signup");
      }
      return;
    }

    const nextState = !isFollowed;
    setIsFollowed(nextState);
    try {
      localStorage.setItem(FOLLOW_STORAGE_KEY, String(nextState));
    } catch {}
    if (nextState) {
      onShowToast("Guli Market profiliga obuna bo‘ldingiz ✨");
    } else {
      onShowToast("Obuna bekor qilindi");
    }
  };

  const handleShareProfile = async () => {
    try {
      window.Telegram?.WebApp?.HapticFeedback?.impactOccurred?.("light");
    } catch {}
    const url = "https://gulii.uz/profile/guli-market";
    if (navigator.share) {
      try {
        await navigator.share({
          title: "Guli Market — Ayollar kiyimlari do‘koni",
          text: "Guli Market rasmiy sahifasi va katalogi",
          url: url,
        });
        return;
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
      }
    }
    copyToClipboard(url);
    onShowToast("Profil havolasi nusxalandi! 📋");
  };

  const formatCount = (n: number) => {
    if (n >= 1000000) return (n / 1000000).toFixed(1).replace(".0", "") + "M";
    if (n >= 1000) return (n / 1000).toFixed(1).replace(".0", "") + "k";
    return n.toLocaleString("uz-UZ");
  };

  return (
    <main
      className="brandProfileContainer"
      aria-label="Guli Market rasmiy profili"
      style={{
        transform: profileBackDragOffset > 0 || isLeavingProfile ? `translate3d(${profileBackDragOffset}px, 0, 0)` : undefined,
        transition: isLeavingProfile ? "transform 240ms cubic-bezier(0.22, 0.61, 0.36, 1)" : profileBackDragOffset === 0 ? "transform 220ms ease-out" : "none",
      }}
    >
      {/* 1. Sticky Instagram Top Bar */}
      <header className="brandProfileTopBar">
        <button
          type="button"
          className="brandProfileBackBtn"
          onClick={onBack}
          aria-label="Orqaga qaytish"
          title="Orqaga"
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <polyline points="15 18 9 12 15 6" />
          </svg>
        </button>

        <div className="brandProfileTitleRow">
          <span className="brandProfileHandle">guli_market</span>
          <span
            className="brandProfileVerifiedBadge"
            title="Tasdiqlangan rasmiy brend"
            aria-label="Tasdiqlangan brend"
          >
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1.2 14.8-4.2-4.2 1.41-1.41 2.79 2.79 6.29-6.29 1.41 1.41-7.7 7.7z" />
            </svg>
          </span>
        </div>

        <button
          type="button"
          className="brandProfileShareBtn"
          onClick={handleShareProfile}
          aria-label="Profil havolasini ulashish"
          title="Ulashish"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="18" cy="5" r="3" />
            <circle cx="6" cy="12" r="3" />
            <circle cx="18" cy="19" r="3" />
            <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
            <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
          </svg>
        </button>
      </header>

      {/* 2. Profile Header & Bio */}
      <section className="brandProfileHeader">
        <div className="brandProfileTopRow">
          {/* Avatar with gradient Story Ring */}
          <div className="brandProfileAvatarWrap">
            <div className="brandProfileAvatarInner">
              <img
                src="/guli-logo.png"
                alt="Guli Market"
                className="brandProfileAvatarImg"
                onError={(e) => {
                  (e.target as HTMLImageElement).src = GULI_LOGO_BASE64 || "/icons/icon-192.png";
                }}
              />
            </div>
          </div>

          {/* 3 Real Instagram Stats */}
          <div className="brandProfileStats">
            <button
              type="button"
              className="brandProfileStatItem"
              onClick={() => {
                setActiveTab("tovarlar");
                setSelectedHighlightCategory("Barchasi");
              }}
            >
              <span className="brandProfileStatNumber">{activeProducts.length}</span>
              <span className="brandProfileStatLabel">Tovar</span>
            </button>

            <button
              type="button"
              className="brandProfileStatItem"
              onClick={handleToggleFollow}
            >
              <span className="brandProfileStatNumber">{formatCount(followersCount)}</span>
              <span className="brandProfileStatLabel">Obunachilar</span>
            </button>

            <div className="brandProfileStatItem">
              <span className="brandProfileStatNumber">1</span>
              <span className="brandProfileStatLabel">Kuzatmoqda</span>
            </div>
          </div>
        </div>

        {/* Bio & Details */}
        <div className="brandProfileBio">
          <div className="brandProfileDisplayName">
            Guli Market
            <span className="brandProfileVerifiedBadge" style={{ width: "15px", height: "15px" }}>
              <svg viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1.2 14.8-4.2-4.2 1.41-1.41 2.79 2.79 6.29-6.29 1.41 1.41-7.7 7.7z" />
              </svg>
            </span>
          </div>

          <div className="brandProfileCategoryTag">Ayollar kiyimlari va ichki kiyimlar brendi</div>

          <p className="brandProfileBioText">
            🌸 Nafis pijamalar, penyuarlar va sifatli ayollar ichki kiyimlari do‘koni.
            {"\n"}🚚 O‘zbekiston bo‘ylab tezkor va xavfsiz yetkazib berish.
            {"\n"}📍 Qo‘qon | Optom Mumtoz bozori
            {"\n"}🏪 3-blok • 1-qator • 1-joy • 27-do‘kon
          </p>

          <div className="brandProfileLinksList">
            <a
              href="https://gulii.uz"
              target="_blank"
              rel="noopener noreferrer"
              className="brandProfileLinkItem"
            >
              🌐 <span>gulii.uz</span>
            </a>

            {socialLinks.telegram && (
              <a
                href={socialLinks.telegram}
                target="_blank"
                rel="noopener noreferrer"
                className="brandProfileLinkItem"
              >
                ✈️ <span>Telegram: @pijama3550</span>
              </a>
            )}

            {socialLinks.instagram && (
              <a
                href={socialLinks.instagram}
                target="_blank"
                rel="noopener noreferrer"
                className="brandProfileLinkItem"
              >
                📸 <span>Instagram: @guli_3550_</span>
              </a>
            )}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="brandProfileActions">
          <button
            type="button"
            className={`brandProfileFollowBtn ${isUserAuthenticated && isFollowed ? "following" : ""}`}
            onClick={handleToggleFollow}
          >
            {isUserAuthenticated && isFollowed ? "✓ Obunadasiz" : "Obuna bo‘lish"}
          </button>

          <button
            type="button"
            className="brandProfileActionBtn"
            onClick={onOpenChat}
          >
            💬 Xabar
          </button>
        </div>
      </section>

      {/* 3. Circular Ad Marquee (Instagram Highlights Region) */}
      <section className="brandProfileHighlights" aria-label="Dumaloq reklama lentasi">
        <SocialPromoSection variant="highlight" maxRows={1} isDark={isDark} />
      </section>

      {/* 4. Instagram Content Tabs */}
      <nav className="brandProfileTabsBar" aria-label="Kontent tablari">
        <button
          type="button"
          className={`brandProfileTabBtn ${activeTab === "tovarlar" ? "active" : ""}`}
          onClick={() => setActiveTab("tovarlar")}
          aria-label="Tovar"
        >
          <span className="brandProfileTabIcon">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="3" y="3" width="7" height="7" />
              <rect x="14" y="3" width="7" height="7" />
              <rect x="14" y="14" width="7" height="7" />
              <rect x="3" y="14" width="7" height="7" />
            </svg>
          </span>
          <span>Tovar</span>
          <span className="brandProfileTabCount">{displayedProducts.length}</span>
        </button>

        <button
          type="button"
          className={`brandProfileTabBtn ${activeTab === "reels" ? "active" : ""}`}
          onClick={() => setActiveTab("reels")}
          aria-label="Reels"
        >
          <span className="brandProfileTabIcon">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
              <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
              <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
            </svg>
          </span>
          <span>Reels</span>
          <span className="brandProfileTabCount">{reels.length}</span>
        </button>

        <button
          type="button"
          className={`brandProfileTabBtn ${activeTab === "reklamalar" ? "active" : ""}`}
          onClick={() => setActiveTab("reklamalar")}
          aria-label="Reklama"
        >
          <span className="brandProfileTabIcon">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <polygon points="23 7 16 12 23 17 23 7" />
              <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
            </svg>
          </span>
          <span>Reklama</span>
          <span className="brandProfileTabCount">{videoAds.length}</span>
        </button>
      </nav>

      {/* 5. Tab Contents */}
      <div
        className="brandProfileGridWrap"
        onTouchStart={handleTabSwipeStart}
        onTouchMove={handleTabSwipeMove}
        onTouchEnd={handleTabSwipeEnd}
        onTouchCancel={() => { tabSwipeStartRef.current = null; setTabDragOffset(0); setProfileBackDragOffset(0); }}
      >
        <div
          ref={tabTrackRef}
          className="brandProfileTabTrack"
          style={{
            transform: `translate3d(calc(${-activeTabIndex * 33.333333}% + ${tabDragOffset}px), 0, 0)`,
            transition: tabDragOffset === 0 ? "transform 280ms cubic-bezier(0.22, 0.61, 0.36, 1)" : "none",
          }}
        >
        {/* Tab 1: Tovarlar (3-column square grid) */}
        <section
          className="brandProfileTabPanel"
          aria-label="Tovar"
          ref={(node) => { tabPanelRefs.current.tovarlar = node; }}
        >
            {selectedHighlightCategory !== "Barchasi" && (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 8px 10px" }}>
                <span style={{ fontSize: "12.5px", fontWeight: "600", color: "var(--text-muted, #71717a)" }}>
                  Bo‘lim: <b>{selectedHighlightCategory}</b> ({displayedProducts.length})
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedHighlightCategory("Barchasi")}
                  style={{
                    background: "none",
                    border: "none",
                    color: "#e11d48",
                    fontSize: "12px",
                    fontWeight: "600",
                    cursor: "pointer",
                  }}
                >
                  Barchasini ko‘rish ✕
                </button>
              </div>
            )}

            {displayedProducts.length > 0 ? (
              <>
                <div className="brandProfileProductGrid">
                  {displayedProducts.slice(0, visibleProductCount).map((product, productIndex) => {
                    const originalImgUrl = resolvePublicMediaUrl(product.image || product.images?.[0] || "");
                    // 400px WebP is sufficient for compact 3-column and 2-column profile tiles.
                    // Cloudflare caches the transformed variant; the original R2 object remains the fallback.
                    const imgUrl = getCategoryRibbonImageUrl(originalImgUrl) || originalImgUrl;
                    const priceFormatted = product.price
                      ? product.price.toLocaleString("uz-UZ") + " so‘m"
                      : "";

                    return (
                      <button
                        key={product.id}
                        type="button"
                        className="brandProfileProductTile"
                        onClick={() => { void handleOpenProfileProduct(product, displayedProducts); }}
                        aria-label={product.name}
                      >
                        <img
                          src={imgUrl}
                          alt={product.name || "Guli Market mahsuloti"}
                          loading="eager"
                          decoding="async"
                          fetchPriority={productIndex < 6 ? "high" : "auto"}
                          className="brandProfileProductImg"
                          onError={(e) => {
                            const image = e.currentTarget;
                            const fallbackStage = Number(image.dataset.fallbackStage || 0);
                            if (fallbackStage === 0 && originalImgUrl && image.src !== originalImgUrl) {
                              image.dataset.fallbackStage = "1";
                              image.src = originalImgUrl;
                              return;
                            }
                            image.dataset.fallbackStage = "2";
                            image.src =
                              "https://images.unsplash.com/photo-1518049362265-d5b2a6467637?auto=format&fit=crop&w=400&q=80";
                          }}
                        />
                        {priceFormatted && (
                          <span className="brandProfileProductBadge">{priceFormatted}</span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {visibleProductCount < displayedProducts.length && (
                  <div
                    ref={productLoadSentinelRef}
                    className="brandProfileAutoLoadSentinel"
                    aria-hidden="true"
                  />
                )}
              </>
            ) : (
              <div className="brandProfileEmptyState">
                <div className="brandProfileEmptyIcon">🛍️</div>
                <h3 className="brandProfileEmptyTitle">Mahsulotlar topilmadi</h3>
                <p className="brandProfileEmptyDesc">
                  Ushbu toifada hozircha tovarlar mavjud emas. Boshqa toifalarni ko‘ring.
                </p>
              </div>
            )}
        </section>

        {/* Tab 2: Reels (3-column vertical 9:16 grid) */}
        <section
          className="brandProfileTabPanel"
          aria-label="Reels"
          ref={(node) => { tabPanelRefs.current.reels = node; }}
        >
            {reels.length > 0 ? (
              <div className="brandProfileReelsGrid">
                {reels.map((reel) => {
                  const viewsFormatted = reel.viewsCount ? formatCount(reel.viewsCount) : "1.2k";

                  return (
                    <button
                      key={reel.id}
                      type="button"
                      className="brandProfileReelTile"
                      onClick={() => onSelectReel(reel.id)}
                      aria-label={reel.caption || "Guli Market Reels videosi"}
                    >
                      <ReelProfileCover reel={reel} eager={activeTab === "reels" && reels.indexOf(reel) < 17} />
                      <div className="brandProfileReelOverlay">
                        <div className="brandProfileReelTopIcon">
                          <svg
                            width="18"
                            height="18"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
                            <polygon points="10 8 16 12 10 16 10 8" fill="currentColor" />
                          </svg>
                        </div>
                        <span className="brandProfileReelViews">
                          <svg viewBox="0 0 24 24" fill="currentColor">
                            <polygon points="5 3 19 12 5 21 5 3" />
                          </svg>
                          {viewsFormatted}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="brandProfileEmptyState">
                <div className="brandProfileEmptyIcon">🎬</div>
                <h3 className="brandProfileEmptyTitle">Reels roliklari yo‘q</h3>
                <p className="brandProfileEmptyDesc">
                  Hozircha faol Reels roliklari mavjud emas. Tez orada yangi videolar qo‘shiladi.
                </p>
              </div>
            )}
        </section>

        {/* Tab 3: Reklamalar (3-column vertical grid) */}
        <section
          className="brandProfileTabPanel"
          aria-label="Reklama"
          ref={(node) => { tabPanelRefs.current.reklamalar = node; }}
        >
            {videoAds.length > 0 ? (
              <div className="brandProfileReelsGrid">
                {videoAds.map((ad, adIndex) => {
                  const poster = ad.poster_url || "https://images.unsplash.com/photo-1518049362265-d5b2a6467637?auto=format&fit=crop&w=400&q=80";

                  return (
                    <button
                      key={ad.id}
                      type="button"
                      className="brandProfileAdTile"
                      onClick={() => setSelectedAdForModal(ad)}
                      aria-label={ad.title || "Reklama videosi"}
                    >
                      <img
                        src={poster}
                        alt={ad.title}
                        loading={activeTab === "reklamalar" && adIndex < 17 ? "eager" : "lazy"}
                        decoding="async"
                        fetchPriority={activeTab === "reklamalar" && adIndex < 17 ? "high" : "low"}
                        className="brandProfileAdPoster"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src =
                            "https://images.unsplash.com/photo-1518049362265-d5b2a6467637?auto=format&fit=crop&w=400&q=80";
                        }}
                      />
                      <span className="brandProfileAdBadge">Reklama</span>
                      <div className="brandProfileAdCaption">{ad.title || "Guli Market"}</div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="brandProfileEmptyState">
                <div className="brandProfileEmptyIcon">📢</div>
                <h3 className="brandProfileEmptyTitle">Faol reklamalar yo‘q</h3>
                <p className="brandProfileEmptyDesc">
                  Hozircha maxsus reklama roliklari mavjud emas. Tovar va Reels bo‘limlarini ko‘ring.
                </p>
              </div>
            )}
        </section>
        </div>
      </div>

      {/* Promos Modal from Highlights */}
      {isPromosOpen && (
        <PromosModal
          language="uz"
          onClose={() => setIsPromosOpen(false)}
          onApplyPromo={(code) => {
            setIsPromosOpen(false);
            onShowToast(`✓ Promo kod: ${code}`);
          }}
          onShowToast={onShowToast}
        />
      )}

      {/* Delivery Terms Modal from Highlights */}
      {isDeliveryOpen && (
        <DeliveryTermsModal
          language="uz"
          onClose={() => setIsDeliveryOpen(false)}
        />
      )}

      {/* Fullscreen Video Ad Modal */}
      {selectedAdForModal && (
        <FullscreenVideoAdModal
          isOpen={Boolean(selectedAdForModal)}
          ad={selectedAdForModal}
          ads={videoAds}
          onClose={() => setSelectedAdForModal(null)}
          onOpenProduct={(prodId) => {
            setSelectedAdForModal(null);
            const target = products.find((p) => String(p.id) === String(prodId));
            if (target) onOpenProduct(target, activeProducts);
          }}
        />
      )}
    </main>
  );
};
