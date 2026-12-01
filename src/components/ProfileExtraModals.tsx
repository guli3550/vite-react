import { useState, useEffect, useMemo, type FC } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  Check,
  Clock,
  Copy,
  CreditCard,
  MapPin,
  Phone,
  Plus,
  RotateCcw,
  Ruler,
  Search,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Ticket,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import { buildApiUrl } from "../lib/apiOrigin";
import type { Language } from "../utils/translations";
import { copyToClipboard } from "../utils/clipboard";
import { GULI_LOGO_BASE64 } from "../utils/guliLogoBase64";
import { getSocialLinks } from "../utils/socialLinks";
import {
  APPAREL_SIZE_CHART,
  BRA_SIZE_CHART,
  extractSocialHandle,
  recommendApparelSize,
  recommendBraSize,
  toSafeExternalHref,
} from "../utils/settingsLogic";
import "./SettingsPages.css";

interface AdminPromo {
  id?: string | number;
  code: string;
  discount_type: "percent" | "fixed";
  discount_value: number;
  min_order_amount?: number | null;
  max_discount_amount?: number | null;
  starts_at?: string | null;
  expires_at?: string | null;
  status: "active" | "expired" | "upcoming" | "exhausted" | "inactive";
  statusLabel: string;
}

export const PromosModal: FC<{
  language: Language;
  onClose: () => void;
  onApplyPromo?: (code: string) => void;
  onShowToast: (msg: string) => void;
}> = ({ language = "uz", onClose, onApplyPromo, onShowToast }) => {
  const isRu = language === "ru";
  const isEn = language === "en";

  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [searchResult, setSearchResult] = useState<{
    status: "found" | "not_found";
    promo?: AdminPromo;
    searchedCode?: string;
  } | null>(null);

  const [deletedCodes, setDeletedCodes] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("guli_deleted_promos") || "[]");
    } catch {
      return [];
    }
  });

  const [customAddedPromos, setCustomAddedPromos] = useState<AdminPromo[]>(() => {
    try {
      const migrationKey = "guli_promo_manual_add_migration_v1";
      if (localStorage.getItem(migrationKey) !== "1") {
        localStorage.removeItem("guli_added_promos");
        localStorage.setItem(migrationKey, "1");
        return [];
      }
      return JSON.parse(localStorage.getItem("guli_added_promos") || "[]");
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const combinedPromos = useMemo(() => {
    const map = new Map<string, AdminPromo>();
    for (const p of customAddedPromos) {
      if (!deletedCodes.includes(p.code.toUpperCase())) {
        map.set(p.code.toUpperCase(), p);
      }
    }
    return Array.from(map.values());
  }, [customAddedPromos, deletedCodes]);

  const handleCopy = async (code: string, isActive: boolean) => {
    if (!isActive) {
      onShowToast(
        isRu
          ? "Этот промокод неактивен или истек"
          : isEn
          ? "This promo code is expired or inactive"
          : "Bu promokod muddati tugagan yoki nofaol"
      );
      return;
    }
    await copyToClipboard(code);
    setCopiedCode(code);
    onShowToast(
      isRu
        ? `✓ Промокод ${code} скопирован`
        : isEn
        ? `✓ Promo code ${code} copied`
        : `✓ ${code} promokodi nusxalandi`
    );
    try {
      window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred?.("success");
    } catch {}
    setTimeout(() => setCopiedCode(null), 2500);
  };

  const handleSearchPromo = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const query = searchQuery.trim().toUpperCase();
    if (!query) {
      onShowToast(
        isRu
          ? "Введите промокод"
          : isEn
          ? "Please enter a promo code"
          : "Iltimos, promokod nomini kiriting"
      );
      return;
    }

    setIsSearching(true);
    setSearchResult(null);

    try {
      const res = await fetch(
        buildApiUrl(
          `/api/promos?code=${encodeURIComponent(query)}&_guli_promo_refresh=${Date.now()}`
        ),
        { cache: "no-store" }
      );
      const data = await res.json();

      if (res.ok && data.success && Array.isArray(data.data) && data.data.length > 0) {
        setSearchResult({
          status: "found",
          promo: data.data[0] as AdminPromo,
          searchedCode: query,
        });
      } else {
        setSearchResult({
          status: "not_found",
          searchedCode: query,
        });
      }
    } catch {
      setSearchResult({
        status: "not_found",
        searchedCode: query,
      });
    } finally {
      setIsSearching(false);
    }
  };

  const handleAddPromo = (promoToAdd: AdminPromo) => {
    const code = promoToAdd.code.toUpperCase();
    const updatedDeleted = deletedCodes.filter((c) => c !== code);
    setDeletedCodes(updatedDeleted);
    localStorage.setItem("guli_deleted_promos", JSON.stringify(updatedDeleted));

    if (!customAddedPromos.some((p) => p.code.toUpperCase() === code)) {
      const updatedAdded = [...customAddedPromos, promoToAdd];
      setCustomAddedPromos(updatedAdded);
      localStorage.setItem("guli_added_promos", JSON.stringify(updatedAdded));
      window.dispatchEvent(new Event("guli-promos-changed"));
    }

    onShowToast(
      isRu
        ? `✓ Промокод ${code} добавлен`
        : isEn
        ? `✓ Promo code ${code} saved`
        : `✓ ${code} promokodi ro‘yxatga qo‘shildi`
    );
    try {
      window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred?.("success");
    } catch {}
    setSearchResult(null);
    setSearchQuery("");
  };

  const handleDeletePromo = (code: string) => {
    const upper = code.toUpperCase();
    const nextDeleted = [...new Set([...deletedCodes, upper])];
    setDeletedCodes(nextDeleted);
    localStorage.setItem("guli_deleted_promos", JSON.stringify(nextDeleted));

    const nextAdded = customAddedPromos.filter((p) => p.code.toUpperCase() !== upper);
    setCustomAddedPromos(nextAdded);
    localStorage.setItem("guli_added_promos", JSON.stringify(nextAdded));
    window.dispatchEvent(new Event("guli-promos-changed"));

    onShowToast(
      isRu
        ? `✓ Промокод ${code} удален`
        : isEn
        ? `✓ Promo code ${code} removed`
        : `✓ ${code} promokodi o‘chirildi`
    );
    try {
      window.Telegram?.WebApp?.HapticFeedback?.impactOccurred?.("light");
    } catch {}
  };

  const formatExpiry = (isoString?: string | null) => {
    if (!isoString) {
      return isRu ? "Бессрочно" : isEn ? "No expiry" : "Muddatsiz";
    }
    try {
      const d = new Date(isoString);
      return d.toLocaleDateString(isRu ? "ru-RU" : isEn ? "en-US" : "uz-UZ", {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
    } catch {
      return isoString;
    }
  };

  const formatDiscount = (p: AdminPromo) => {
    if (p.discount_type === "percent") {
      return isRu
        ? `Скидка ${p.discount_value}%`
        : isEn
        ? `${p.discount_value}% Off`
        : `${p.discount_value}% Chegirma`;
    }
    const amt = Number(p.discount_value).toLocaleString(isRu ? "ru-RU" : isEn ? "en-US" : "uz-UZ");
    return isRu
      ? `Скидка ${amt} сум`
      : isEn
      ? `${amt} UZS off`
      : `${amt} so‘m chegirma`;
  };

  const statusText = (status: AdminPromo["status"]) => {
    if (status === "active") return isRu ? "Активен" : isEn ? "Active" : "Faol";
    if (status === "expired") return isRu ? "Истек" : isEn ? "Expired" : "Muddati tugagan";
    if (status === "exhausted") return isRu ? "Лимит исчерпан" : isEn ? "Limit reached" : "Limit tugagan";
    if (status === "upcoming") return isRu ? "Скоро" : isEn ? "Upcoming" : "Tez orada";
    return isRu ? "Неактивен" : isEn ? "Inactive" : "Nofaol";
  };

  return (
    <div
      className="gsModalOverlay"
      onMouseDown={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="promos-modal-title"
    >
      <div
        className="gsModalCard"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header className="gsModalHeader">
          <div className="gsHeaderTitles">
            <span className="gsEyebrow">
              {isRu ? "СКИДКИ И КУПОНЫ" : isEn ? "DEALS & COUPONS" : "RASMIY TAKLIFLAR"}
            </span>
            <h2 id="promos-modal-title">
              {isRu ? "Промокоды и купоны" : isEn ? "Promo Codes & Coupons" : "Promokodlar va Kuponlar"}
            </h2>
          </div>
          <button
            type="button"
            className="gsIconBtn"
            onClick={onClose}
            aria-label={isRu ? "Закрыть" : isEn ? "Close" : "Yopish"}
          >
            <X size={18} strokeWidth={2.2} />
          </button>
        </header>

        <div className="gsModalBody">
          <div className="gsBodyInner" style={{ gap: "14px" }}>
            <form onSubmit={handleSearchPromo} className="gsSearchRow">
              <input
                type="text"
                className="gsInputControl"
                style={{ flex: 1, fontVariantNumeric: "normal" }}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  isRu
                    ? "Введите промокод (напр. GULI2025)..."
                    : isEn
                    ? "Enter promo code (e.g. GULI2025)..."
                    : "Promokodni kiriting (masalan: GULI2025)..."
                }
              />
              <button
                type="submit"
                disabled={isSearching}
                className="gsPrimaryBtn"
                style={{ width: "auto", minWidth: "110px", padding: "0 16px" }}
              >
                <Search size={15} strokeWidth={2.2} />
                <span>
                  {isSearching
                    ? isRu
                      ? "Поиск..."
                      : isEn
                      ? "Checking..."
                      : "Qidiruv..."
                    : isRu
                    ? "Найти"
                    : isEn
                    ? "Find"
                    : "Qidirish"}
                </span>
              </button>
            </form>

            {searchResult && (
              <div>
                {searchResult.status === "found" && searchResult.promo ? (
                  <div
                    className="gsInfoCard"
                    style={{
                      borderColor: "var(--gs-success-border)",
                      background: "var(--gs-success-bg)",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", gap: "12px", flexWrap: "wrap" }}>
                      <div>
                        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                          <strong
                            style={{
                              fontSize: "16px",
                              fontWeight: 850,
                              letterSpacing: "0.08em",
                              color: "var(--gs-text)",
                            }}
                          >
                            {searchResult.promo.code}
                          </strong>
                          <span aria-hidden="true" style={{ color: "var(--gs-text-muted)" }}>·</span>
                          <span
                            className={`gsStatusText ${
                              searchResult.promo.status === "active" ? "is-active" : "is-muted"
                            }`}
                          >
                            {statusText(searchResult.promo.status)}
                          </span>
                        </div>
                        <div style={{ marginTop: "6px", fontSize: "14px", fontWeight: 800, color: "var(--gs-accent)" }}>
                          {formatDiscount(searchResult.promo)}
                        </div>
                        <div style={{ marginTop: "4px", fontSize: "12px", color: "var(--gs-text-muted)" }}>
                          {isRu ? "Срок:" : isEn ? "Expires:" : "Muddat:"}{" "}
                          <strong style={{ color: "var(--gs-text)" }}>
                            {formatExpiry(searchResult.promo.expires_at)}
                          </strong>
                          {searchResult.promo.min_order_amount ? (
                            <>
                              {" · "}
                              {isRu ? "Мин. заказ:" : isEn ? "Min. order:" : "Min. xarid:"}{" "}
                              <strong style={{ color: "var(--gs-text)", fontVariantNumeric: "tabular-nums" }}>
                                {Number(searchResult.promo.min_order_amount).toLocaleString("uz-UZ")}
                              </strong>
                            </>
                          ) : null}
                        </div>
                      </div>

                      <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                        <button
                          type="button"
                          className="gsPrimaryBtn"
                          style={{ width: "auto", minHeight: "40px", padding: "8px 14px", fontSize: "12.5px" }}
                          onClick={() => handleAddPromo(searchResult.promo!)}
                        >
                          <Plus size={15} strokeWidth={2.4} />
                          <span>{isRu ? "Сохранить" : isEn ? "Save" : "Saqlash"}</span>
                        </button>
                        <button
                          type="button"
                          className="gsSecondaryBtn"
                          style={{ minHeight: "40px", padding: "8px 12px", fontSize: "12.5px" }}
                          onClick={() => {
                            handleCopy(searchResult.promo!.code, searchResult.promo!.status === "active");
                            if (onApplyPromo) onApplyPromo(searchResult.promo!.code);
                          }}
                        >
                          <Copy size={14} strokeWidth={2.2} />
                          <span>{isRu ? "Применить" : isEn ? "Use" : "Qo‘llash"}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="gsAlertBox">
                    <span>
                      {isRu
                        ? `Промокод «${searchResult.searchedCode}» не найден. Проверьте правильность ввода.`
                        : isEn
                        ? `Promo code "${searchResult.searchedCode}" was not found. Please check spelling.`
                        : `«${searchResult.searchedCode}» promokodi topilmadi. Kodni to‘g‘ri kiritganingizni tekshiring.`}
                    </span>
                  </div>
                )}
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span className="gsSectionTitle" style={{ fontSize: "13.5px" }}>
                {isRu
                  ? `Сохраненные промокоды (${combinedPromos.length})`
                  : isEn
                  ? `Saved promo codes (${combinedPromos.length})`
                  : `Saqlangan promokodlar (${combinedPromos.length})`}
              </span>
            </div>

            {combinedPromos.length === 0 ? (
              <div className="gsEmptyBox">
                <span className="gsSectionIcon" style={{ margin: "0 auto 10px", width: "44px", height: "44px" }}>
                  <Ticket size={20} />
                </span>
                <h4 style={{ margin: "0 0 6px", fontSize: "14.5px", fontWeight: 800, color: "var(--gs-text)" }}>
                  {isRu
                    ? "Нет сохраненных промокодов"
                    : isEn
                    ? "No saved promo codes yet"
                    : "Saqlangan promokodlar yo‘q"}
                </h4>
                <p className="gsIntroText" style={{ fontSize: "12.5px" }}>
                  {isRu
                    ? "Найдите промокод через поиск выше или отсканируйте QR-код при оформлении заказа."
                    : isEn
                    ? "Search a GULI promo code above or scan a promo QR code at checkout."
                    : "Yuqoridagi qidiruv orqali promokodni tekshirib saqlang yoki savatda QR-skanerdan foydalaning."}
                </p>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                {combinedPromos.map((p) => {
                  const isActive = p.status === "active";
                  return (
                    <div
                      key={p.code}
                      className="gsInfoCard"
                      style={{ opacity: isActive ? 1 : 0.72 }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "10px", flexWrap: "wrap" }}>
                        <div style={{ flex: 1, minWidth: "180px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                            <strong
                              style={{
                                fontSize: "15px",
                                fontWeight: 850,
                                letterSpacing: "0.08em",
                                color: "var(--gs-text)",
                              }}
                            >
                              {p.code}
                            </strong>
                            <span aria-hidden="true" style={{ color: "var(--gs-text-muted)" }}>·</span>
                            <span className={`gsStatusText ${isActive ? "is-active" : "is-muted"}`}>
                              {statusText(p.status)}
                            </span>
                          </div>

                          <div style={{ fontSize: "14px", fontWeight: 800, color: "var(--gs-accent)", marginTop: "4px" }}>
                            {formatDiscount(p)}
                          </div>

                          <div
                            style={{
                              marginTop: "6px",
                              fontSize: "11.5px",
                              color: "var(--gs-text-muted)",
                              display: "flex",
                              flexDirection: "column",
                              gap: "3px",
                              fontVariantNumeric: "tabular-nums",
                            }}
                          >
                            <span style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
                              <Calendar size={12} />
                              <span>{formatExpiry(p.expires_at)}</span>
                            </span>
                            <span style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
                              <ShoppingBag size={12} />
                              <span>
                                {p.min_order_amount
                                  ? `${isRu ? "Мин. заказ:" : isEn ? "Min:" : "Min. xarid:"} ${Number(
                                      p.min_order_amount
                                    ).toLocaleString("uz-UZ")}`
                                  : isRu
                                  ? "Без минимальной суммы"
                                  : isEn
                                  ? "No minimum spend"
                                  : "Minimal xarid cheklovisiz"}
                              </span>
                            </span>
                            {p.max_discount_amount ? (
                              <span style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
                                <ShieldCheck size={12} />
                                <span>
                                  {isRu ? "Макс.:" : isEn ? "Max:" : "Maks.:"}{" "}
                                  {Number(p.max_discount_amount).toLocaleString("uz-UZ")}
                                </span>
                              </span>
                            ) : null}
                          </div>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          {isActive && (
                            <button
                              type="button"
                              className="gsSecondaryBtn"
                              style={{ minHeight: "40px", padding: "8px 12px", fontSize: "12px" }}
                              onClick={() => {
                                handleCopy(p.code, true);
                                if (onApplyPromo) onApplyPromo(p.code);
                              }}
                            >
                              {copiedCode === p.code ? <Check size={14} color="var(--gs-success)" /> : <Copy size={14} />}
                              <span>
                                {copiedCode === p.code
                                  ? isRu
                                    ? "Скопировано"
                                    : isEn
                                    ? "Copied"
                                    : "Nusxalandi"
                                  : isRu
                                  ? "Применить"
                                  : isEn
                                  ? "Use"
                                  : "Qo‘llash"}
                              </span>
                            </button>
                          )}

                          <button
                            type="button"
                            className="gsDangerBtn"
                            style={{ minHeight: "40px", minWidth: "40px", padding: "8px 10px" }}
                            onClick={() => handleDeletePromo(p.code)}
                            aria-label={isRu ? "Удалить" : isEn ? "Remove" : "O‘chirish"}
                            title={isRu ? "Удалить" : isEn ? "Remove" : "O‘chirish"}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <footer className="gsModalFooter">
          <div className="gsFooterInner">
            <button type="button" className="gsPrimaryBtn" onClick={onClose}>
              {isRu ? "Понятно" : isEn ? "Got it" : "Tushunarli"}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
};

export const DeliveryTermsModal: FC<{
  language: Language;
  onClose: () => void;
}> = ({ language = "uz", onClose }) => {
  const isRu = language === "ru";
  const isEn = language === "en";

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="gsModalOverlay is-fullscreen"
      onMouseDown={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="delivery-terms-modal-title"
    >
      <div
        className="gsModalCard"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header className="gsModalHeader">
          <div className="gsHeaderInner">
            <div className="gsHeaderLead">
              <button
                type="button"
                className="gsIconBtn"
                onClick={onClose}
                aria-label={isRu ? "Назад" : isEn ? "Back" : "Ortga"}
              >
                <ArrowLeft size={18} strokeWidth={2.2} />
              </button>
              <div className="gsHeaderTitles">
                <span className="gsEyebrow">
                  {isRu ? "ЛОГИСТИКА И ГАРАНТИЯ" : isEn ? "DELIVERY & POLICY" : "LOGISTIKA VA KAFOLAT"}
                </span>
                <h2 id="delivery-terms-modal-title">
                  {isRu ? "Доставка и возврат" : isEn ? "Delivery & Returns" : "Yetkazib berish va qaytarish"}
                </h2>
              </div>
            </div>
            <button
              type="button"
              className="gsIconBtn"
              onClick={onClose}
              aria-label={isRu ? "Закрыть" : isEn ? "Close" : "Yopish"}
            >
              <X size={18} strokeWidth={2.2} />
            </button>
          </div>
        </header>

        <div className="gsModalBody">
          <div className="gsBodyInner">
            <div className="gsFeatureGrid is-two-col">
              <article className="gsInfoCard">
                <div className="gsInfoCardTop">
                  <span className="gsInfoCardIcon">
                    <MapPin size={20} strokeWidth={2.1} />
                  </span>
                  <div>
                    <span className="gsInfoCardEyebrow">BTS POCHTA</span>
                    <h3 className="gsInfoCardTitle">
                      {isRu
                        ? "Выдача в отделениях BTS"
                        : isEn
                        ? "BTS Branch Pickup Network"
                        : "BTS Pochta filiallariga yetkazish"}
                    </h3>
                    <p className="gsInfoCardText">
                      {isRu
                        ? "При оформлении заказа вы выбираете ближайшее отделение BTS Почты по вашему городу или району."
                        : isEn
                        ? "At checkout, select your nearest BTS Pochta pickup branch across Uzbekistan."
                        : "Buyurtma berishda respublika bo‘ylab o‘zingizga eng yaqin BTS Pochta filialini qidirib tanlaysiz."}
                    </p>
                  </div>
                </div>
              </article>

              <article className="gsInfoCard">
                <div className="gsInfoCardTop">
                  <span className="gsInfoCardIcon">
                    <Truck size={20} strokeWidth={2.1} />
                  </span>
                  <div>
                    <span className="gsInfoCardEyebrow">
                      {isRu ? "ТАРИФЫ" : isEn ? "SHIPPING RATES" : "TARIFLAR"}
                    </span>
                    <h3 className="gsInfoCardTitle" style={{ fontVariantNumeric: "tabular-nums" }}>
                      {isRu
                        ? "Бесплатно от 600 000 сум"
                        : isEn
                        ? "Free from 600,000 UZS"
                        : "600 000 so‘mdan — Bepul"}
                    </h3>
                    <p className="gsInfoCardText" style={{ fontVariantNumeric: "tabular-nums" }}>
                      {isRu
                        ? "Доставка бесплатна при сумме заказа от 600 000 сум. Стандартная доставка для меньших заказов — 20 000 сум."
                        : isEn
                        ? "Orders of 600,000 UZS or more ship free across Uzbekistan. Standard fee below threshold is 20,000 UZS."
                        : "600 000 so‘m va undan yuqori xaridlar uchun yetkazish bepul. Ungacha standart tarif — 20 000 so‘m."}
                    </p>
                  </div>
                </div>
              </article>
            </div>

            <article className="gsInfoCard">
              <div className="gsInfoCardTop">
                <span className="gsInfoCardIcon">
                  <Clock size={20} strokeWidth={2.1} />
                </span>
                <div>
                  <span className="gsInfoCardEyebrow">
                    {isRu ? "СРОКИ ДОСТАВКИ" : isEn ? "TRANSIT WINDOWS" : "YETKAZISH MUDDATLARI"}
                  </span>
                  <h3 className="gsInfoCardTitle">
                    {isRu
                      ? "Ориентировочное время в пути"
                      : isEn
                      ? "Estimated delivery time by region"
                      : "Hududlar bo‘yicha aniq muddatlar"}
                  </h3>
                  <ul className="gsBulletList" style={{ fontVariantNumeric: "tabular-nums" }}>
                    {isRu ? (
                      <>
                        <li>
                          <strong>Коканд:</strong> 1 рабочий день
                        </li>
                        <li>
                          <strong>Ташкент, Андижан, Наманган, Фергана:</strong> 3 рабочих дня
                        </li>
                        <li>
                          <strong>Другие регионы Узбекистана:</strong> 5 рабочих дней
                        </li>
                      </>
                    ) : isEn ? (
                      <>
                        <li>
                          <strong>Kokand:</strong> 1 business day
                        </li>
                        <li>
                          <strong>Tashkent, Andijan, Namangan, Fergana:</strong> 3 business days
                        </li>
                        <li>
                          <strong>Other regions of Uzbekistan:</strong> 5 business days
                        </li>
                      </>
                    ) : (
                      <>
                        <li>
                          <strong>Qo‘qon shahri ichida:</strong> 1 ish kuni
                        </li>
                        <li>
                          <strong>Toshkent, Andijon, Namangan, Farg‘ona:</strong> 3 ish kuni
                        </li>
                        <li>
                          <strong>Voha va boshqa viloyatlar:</strong> 5 ish kuni
                        </li>
                      </>
                    )}
                  </ul>
                </div>
              </div>
            </article>

            <div className="gsFeatureGrid is-two-col">
              <article className="gsInfoCard">
                <div className="gsInfoCardTop">
                  <span className="gsInfoCardIcon">
                    <CreditCard size={20} strokeWidth={2.1} />
                  </span>
                  <div>
                    <span className="gsInfoCardEyebrow">
                      {isRu ? "ОПЛАТА И КЭШБЭК" : isEn ? "PAYMENT & CASHBACK" : "TO‘LOV VA KESHBEK"}
                    </span>
                    <h3 className="gsInfoCardTitle">
                      {isRu
                        ? "Uzcard / Humo и проверка чека"
                        : isEn
                        ? "Uzcard / Humo & 2h Verification"
                        : "Uzcard / Humo va 2–4 soatlik tekshiruv"}
                    </h3>
                    <p className="gsInfoCardText">
                      {isRu
                        ? "Оплата переводом через Click, Payme, Uzum Bank или Beepul с загрузкой чека (подтверждение за 2–4 часа). Работают промокоды, QR-сканер и 2% кэшбэк."
                        : isEn
                        ? "Pay via Click, Payme, Uzum Bank, or Beepul and attach receipt (verified within 2–4 hours). Promo codes, QR scanner, and 2% cashback apply."
                        : "Click, Payme, Uzum Bank yoki Beepul orqali rasmiy kartaga to‘lov qilib chek yuklaysiz (admin 2–4 soatda tasdiqlaydi). 2% keshbek va QR/promokodlar ishlaydi."}
                    </p>
                  </div>
                </div>
              </article>

              <article className="gsInfoCard">
                <div className="gsInfoCardTop">
                  <span className="gsInfoCardIcon">
                    <ShieldCheck size={20} strokeWidth={2.1} />
                  </span>
                  <div>
                    <span className="gsInfoCardEyebrow">
                      {isRu ? "ПРИВАТНОСТЬ" : isEn ? "PRIVACY PACKAGING" : "MAXFIY QADOQLASH"}
                    </span>
                    <h3 className="gsInfoCardTitle">
                      {isRu
                        ? "100% анонимная упаковка"
                        : isEn
                        ? "100% Discreet Packaging"
                        : "100% Maxfiy va neytral qadoq"}
                    </h3>
                    <p className="gsInfoCardText">
                      {isRu
                        ? "Все заказы упаковываются в плотный непрозрачный пакет без логотипов белья и описания содержимого снаружи."
                        : isEn
                        ? "Every order ships in opaque, unbranded packaging with zero product details visible on the outside."
                        : "Buyurtmalar shaffof bo‘lmagan, neytral qadoqda jo‘natiladi. Tashqarisida ichki kiyim nomi yoki mazmuni ko‘rsatilmaydi."}
                    </p>
                  </div>
                </div>
              </article>
            </div>

            <article className="gsInfoCard">
              <div className="gsInfoCardTop">
                <span className="gsInfoCardIcon">
                  <RotateCcw size={20} strokeWidth={2.1} />
                </span>
                <div>
                  <span className="gsInfoCardEyebrow">
                    {isRu ? "ОБМЕН И ВОЗВРАТ" : isEn ? "EXCHANGE POLICY" : "ALMASHTIRISH VA QAYTARISH"}
                  </span>
                  <h3 className="gsInfoCardTitle">
                    {isRu
                      ? "Обмен в течение 24 часов"
                      : isEn
                      ? "24-Hour Size & Defect Exchange"
                      : "24 soat ichida almashtirish kafolati"}
                  </h3>
                  <p className="gsInfoCardText">
                    {isRu
                      ? "Если размер не подошел или выявлен заводской брак, напишите в GULI Chat в течение 24 часов после получения — при сохранении бирок и неповрежденной упаковки мы поможем оформить обмен с учетом гигиенических стандартов."
                      : isEn
                      ? "If sizing doesn’t fit or a defect is found, message GULI Chat within 24 hours of pickup with unworn items, intact tags, and original packaging."
                      : "Agar o‘lcham to‘g‘ri kelmasa yoki ishlab chiqarish nuqsoni bo‘lsa, buyurtma olinganidan 24 soat ichida GULI Chatga murojaat qiling. Kiyilmagan, birkasi va asl qadog‘i saqlangan mahsulot gigiyena qoidalariga muvofiq almashtiriladi."}
                  </p>
                </div>
              </div>
            </article>
          </div>
        </div>

        <footer className="gsModalFooter">
          <div className="gsFooterInner">
            <button type="button" className="gsPrimaryBtn" onClick={onClose}>
              {isRu ? "Понятно" : isEn ? "Got it" : "Tushunarli"}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
};

export const SizeGuideModal: FC<{
  language: Language;
  onClose: () => void;
}> = ({ language = "uz", onClose }) => {
  const [tab, setTab] = useState<"bra" | "panties">("bra");
  const [underbustCm, setUnderbustCm] = useState<string>("75");
  const [bustCm, setBustCm] = useState<string>("90");
  const [waistCm, setWaistCm] = useState<string>("72");
  const [hipsCm, setHipsCm] = useState<string>("97");
  const [selectedSize, setSelectedSize] = useState<string | null>(null);

  const isRu = language === "ru";
  const isEn = language === "en";

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const braRecommendation = useMemo(
    () => recommendBraSize(Number(underbustCm), Number(bustCm)),
    [underbustCm, bustCm]
  );

  const apparelRecommendation = useMemo(
    () => recommendApparelSize(Number(waistCm), Number(hipsCm)),
    [waistCm, hipsCm]
  );

  const highlightedBra = selectedSize || braRecommendation?.size || "";
  const highlightedApparel = selectedSize || apparelRecommendation?.intl || "";

  return (
    <div
      className="gsModalOverlay is-fullscreen"
      onMouseDown={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="size-guide-modal-title"
    >
      <div
        className="gsModalCard"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header className="gsModalHeader">
          <div className="gsHeaderInner">
            <div className="gsHeaderLead">
              <button
                type="button"
                className="gsIconBtn"
                onClick={onClose}
                aria-label={isRu ? "Назад" : isEn ? "Back" : "Ortga"}
              >
                <ArrowLeft size={18} strokeWidth={2.2} />
              </button>
              <div className="gsHeaderTitles">
                <span className="gsEyebrow">
                  {isRu ? "ПОДБОР РАЗМЕРА" : isEn ? "FIT & SIZING" : "O‘LCHAM TANLASH"}
                </span>
                <h2 id="size-guide-modal-title">
                  {isRu ? "Таблица размеров" : isEn ? "Size Guide" : "O‘lchamlar jadvali"}
                </h2>
              </div>
            </div>
            <button
              type="button"
              className="gsIconBtn"
              onClick={onClose}
              aria-label={isRu ? "Закрыть" : isEn ? "Close" : "Yopish"}
            >
              <X size={18} strokeWidth={2.2} />
            </button>
          </div>
        </header>

        <div className="gsModalBody">
          <div className="gsBodyInner">
            {/* Category Tabs */}
            <div className="gsSegmentGrid2">
              <button
                type="button"
                className={`gsChoiceTile ${tab === "bra" ? "is-active" : ""}`}
                style={{ justifyContent: "center" }}
                onClick={() => {
                  setTab("bra");
                  setSelectedSize(null);
                }}
              >
                {isRu ? "Бюстгальтеры" : isEn ? "Bras & Sets" : "Byustgalterlar"}
              </button>
              <button
                type="button"
                className={`gsChoiceTile ${tab === "panties" ? "is-active" : ""}`}
                style={{ justifyContent: "center" }}
                onClick={() => {
                  setTab("panties");
                  setSelectedSize(null);
                }}
              >
                {isRu
                  ? "Трусики и пижамы"
                  : isEn
                  ? "Panties & Sleepwear"
                  : "Trusik va Pijamalar"}
              </button>
            </div>

            {tab === "bra" ? (
              <>
                {/* Interactive Bra Size Calculator */}
                <section className="gsCalculatorCard">
                  <div className="gsSectionHeader">
                    <span className="gsSectionIcon">
                      <Ruler size={17} />
                    </span>
                    <div>
                      <h3 className="gsSectionTitle">
                        {isRu
                          ? "Быстрый калькулятор размера"
                          : isEn
                          ? "Quick Size Finder"
                          : "Tezkor o‘lcham kalkulyatori"}
                      </h3>
                      <small className="gsSectionSub">
                        {isRu
                          ? "Измерьте сантиметровой лентой без утяжки"
                          : isEn
                          ? "Measure comfortably in centimeters"
                          : "Santimetr lentada siqmasdan o‘lchab kiriting"}
                      </small>
                    </div>
                  </div>

                  <div className="gsInputGrid2">
                    <div>
                      <label htmlFor="size-underbust-input" className="gsInputLabel">
                        {isRu
                          ? "Под грудью (см)"
                          : isEn
                          ? "Underbust (cm)"
                          : "Ko‘krak osti (sm)"}
                      </label>
                      <input
                        id="size-underbust-input"
                        type="number"
                        min={60}
                        max={105}
                        className="gsInputControl"
                        value={underbustCm}
                        onChange={(e) => {
                          setUnderbustCm(e.target.value);
                          setSelectedSize(null);
                        }}
                      />
                    </div>
                    <div>
                      <label htmlFor="size-bust-input" className="gsInputLabel">
                        {isRu
                          ? "Обхват груди (см)"
                          : isEn
                          ? "Bust (cm)"
                          : "Ko‘krak aylanasi (sm)"}
                      </label>
                      <input
                        id="size-bust-input"
                        type="number"
                        min={72}
                        max={125}
                        className="gsInputControl"
                        value={bustCm}
                        onChange={(e) => {
                          setBustCm(e.target.value);
                          setSelectedSize(null);
                        }}
                      />
                    </div>
                  </div>

                  <div className="gsCalcResult">
                    <span style={{ fontSize: "12.5px", fontWeight: 700, color: "var(--gs-text)" }}>
                      {braRecommendation
                        ? isRu
                          ? "Рекомендуемый размер:"
                          : isEn
                          ? "Recommended size:"
                          : "Tavsiya etilgan o‘lcham:"
                        : isRu
                        ? "Введите корректные параметры (под грудью < грудь)"
                        : isEn
                        ? "Enter valid measurements (underbust < bust)"
                        : "To‘g‘ri o‘lchamlarni kiriting (ko‘krak osti < ko‘krak)"}
                    </span>
                    {braRecommendation && (
                      <strong className="gsCalcResultSize">{braRecommendation.size}</strong>
                    )}
                  </div>
                </section>

                {/* Size Table */}
                <div className="gsSizeTableCard">
                  <table className="gsSizeTable">
                    <thead>
                      <tr>
                        <th>{isRu ? "Размер" : isEn ? "Size" : "O‘lcham"}</th>
                        <th>{isRu ? "Под грудью" : isEn ? "Underbust" : "Ko‘krak osti"}</th>
                        <th>{isRu ? "Обхват груди" : isEn ? "Bust" : "Ko‘krak aylanasi"}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {BRA_SIZE_CHART.map((row) => (
                        <tr
                          key={row.size}
                          className={`is-selectable ${
                            highlightedBra === row.size ? "is-highlighted" : ""
                          }`}
                          onClick={() => setSelectedSize(row.size)}
                        >
                          <td>
                            <span className="gsSizeCode">{row.size}</span>
                          </td>
                          <td>{row.underbust} {isRu ? "см" : isEn ? "cm" : "sm"}</td>
                          <td>{row.bust} {isRu ? "см" : isEn ? "cm" : "sm"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <>
                {/* Interactive Apparel Size Calculator */}
                <section className="gsCalculatorCard">
                  <div className="gsSectionHeader">
                    <span className="gsSectionIcon">
                      <Ruler size={17} />
                    </span>
                    <div>
                      <h3 className="gsSectionTitle">
                        {isRu
                          ? "Калькулятор для пижам и белья"
                          : isEn
                          ? "Sleepwear & Bottoms Finder"
                          : "Pijama va trusik kalkulyatori"}
                      </h3>
                      <small className="gsSectionSub">
                        {isRu
                          ? "По обхвату талии и самой широкой части бедер"
                          : isEn
                          ? "Based on waist and widest hip circumference"
                          : "Bel va sonning eng keng qismi bo‘yicha"}
                      </small>
                    </div>
                  </div>

                  <div className="gsInputGrid2">
                    <div>
                      <label htmlFor="size-waist-input" className="gsInputLabel">
                        {isRu ? "Талия (см)" : isEn ? "Waist (cm)" : "Bel aylanasi (sm)"}
                      </label>
                      <input
                        id="size-waist-input"
                        type="number"
                        min={50}
                        max={120}
                        className="gsInputControl"
                        value={waistCm}
                        onChange={(e) => {
                          setWaistCm(e.target.value);
                          setSelectedSize(null);
                        }}
                      />
                    </div>
                    <div>
                      <label htmlFor="size-hips-input" className="gsInputLabel">
                        {isRu ? "Бедра (см)" : isEn ? "Hips (cm)" : "Son aylanasi (sm)"}
                      </label>
                      <input
                        id="size-hips-input"
                        type="number"
                        min={70}
                        max={140}
                        className="gsInputControl"
                        value={hipsCm}
                        onChange={(e) => {
                          setHipsCm(e.target.value);
                          setSelectedSize(null);
                        }}
                      />
                    </div>
                  </div>

                  <div className="gsCalcResult">
                    <span style={{ fontSize: "12.5px", fontWeight: 700, color: "var(--gs-text)" }}>
                      {apparelRecommendation
                        ? isRu
                          ? `Подходящий размер (UZ ${apparelRecommendation.uz}):`
                          : isEn
                          ? `Recommended size (UZ ${apparelRecommendation.uz}):`
                          : `Mos o‘lcham (UZ ${apparelRecommendation.uz}):`
                        : isRu
                        ? "Введите корректные параметры в см"
                        : isEn
                        ? "Enter valid measurements in cm"
                        : "O‘lchamlarni sm da to‘g‘ri kiriting"}
                    </span>
                    {apparelRecommendation && (
                      <strong className="gsCalcResultSize">{apparelRecommendation.intl}</strong>
                    )}
                  </div>
                </section>

                {/* Apparel Size Table */}
                <div className="gsSizeTableCard">
                  <table className="gsSizeTable">
                    <thead>
                      <tr>
                        <th>{isRu ? "Междунар." : isEn ? "Intl" : "Xalqaro"}</th>
                        <th>{isRu ? "Узбекистан" : isEn ? "UZ Size" : "O‘zbekiston"}</th>
                        <th>{isRu ? "Талия / Бедра" : isEn ? "Waist / Hips" : "Bel / Son"}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {APPAREL_SIZE_CHART.map((row) => (
                        <tr
                          key={row.intl}
                          className={`is-selectable ${
                            highlightedApparel === row.intl ? "is-highlighted" : ""
                          }`}
                          onClick={() => setSelectedSize(row.intl)}
                        >
                          <td>
                            <span className="gsSizeCode">{row.intl}</span>
                          </td>
                          <td>{row.uz}</td>
                          <td>
                            {row.waist} / {row.hips} {isRu ? "см" : isEn ? "cm" : "sm"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            <p className="gsIntroText" style={{ fontSize: "12px" }}>
              {isRu
                ? "Совет: если ваш параметр находится на границе двух размеров, для свободной посадки пижамы выбирайте больший вариант, или напишите в GULI Chat."
                : isEn
                ? "Tip: If you fall between two sizes, choose the larger size for relaxed sleepwear fit or consult GULI Chat."
                : "Maslahat: Ko‘rsatkichingiz ikki o‘lcham oralig‘ida bo‘lsa, pijama uchun kattaroq o‘lchamni tanlang yoki GULI Chatdan aniqlashtiring."}
            </p>
          </div>
        </div>

        <footer className="gsModalFooter">
          <div className="gsFooterInner">
            <button type="button" className="gsPrimaryBtn" onClick={onClose}>
              {isRu ? "Понятно" : isEn ? "Got it" : "Tushunarli"}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
};

export const AboutBrandModal: FC<{
  language: Language;
  onClose: () => void;
}> = ({ language = "uz", onClose }) => {
  const isRu = language === "ru";
  const isEn = language === "en";

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const socialLinks = getSocialLinks();
  const tgHref = toSafeExternalHref(socialLinks.telegram);
  const tgHandle = extractSocialHandle(socialLinks.telegram, "@pijama3550");
  const igHref = toSafeExternalHref(socialLinks.instagram);
  const igHandle = extractSocialHandle(socialLinks.instagram, "@guli_3550_");

  const callCenterPhone =
    (typeof localStorage !== "undefined" && localStorage.getItem("guli_callcenter_phone")) ||
    "+998 90 581 11 17";
  const callCenterHref = `tel:${callCenterPhone.replace(/\s+/g, "")}`;

  return (
    <div
      className="gsModalOverlay is-fullscreen"
      onMouseDown={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-brand-modal-title"
    >
      <div
        className="gsModalCard"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header className="gsModalHeader">
          <div className="gsHeaderInner">
            <div className="gsHeaderLead">
              <button
                type="button"
                className="gsIconBtn"
                onClick={onClose}
                aria-label={isRu ? "Назад" : isEn ? "Back" : "Ortga"}
              >
                <ArrowLeft size={18} strokeWidth={2.2} />
              </button>
              <div className="gsHeaderTitles">
                <span className="gsEyebrow">
                  {isRu ? "О МАГАЗИНЕ" : isEn ? "ABOUT GULI MARKET" : "DO‘KON HAQIDA"}
                </span>
                <h2 id="about-brand-modal-title">GULI Market</h2>
              </div>
            </div>
            <button
              type="button"
              className="gsIconBtn"
              onClick={onClose}
              aria-label={isRu ? "Закрыть" : isEn ? "Close" : "Yopish"}
            >
              <X size={18} strokeWidth={2.2} />
            </button>
          </div>
        </header>

        <div className="gsModalBody">
          <div className="gsBodyInner">
            <section className="gsBrandHero">
              <div className="gsBrandLogoRing guli-brand-circle-logo">
                <img src={GULI_LOGO_BASE64} alt="GULI Market" />
              </div>
              <h3>
                {isRu
                  ? "Эстетика комфорта и забота о деталях"
                  : isEn
                  ? "Everyday Elegance & Thoughtful Fit"
                  : "Nafislik, qulaylik va ehtiyotkor xizmat"}
              </h3>
              <p>
                {isRu
                  ? "GULI Market — онлайн-бутик женского нижнего белья, шелковых и хлопковых пижам, пеньюаров и домашней одежды. Мы тщательно подбираем гипоаллергенные ткани, контролируем размеры и доставляем заказы в полностью конфиденциальной упаковке."
                  : isEn
                  ? "GULI Market is an online boutique offering curated women’s lingerie, cotton and silk sleepwear, and loungewear with verified sizing and discreet delivery across Uzbekistan."
                  : "GULI Market — ayollar ichki kiyimlari, ipak va paxta pijamalar, penyuvar hamda uy kiyimlari onlayn do‘koni. Har bir model sifatli, teriga yoqimli matolardan saralanadi va buyurtmalar to‘liq maxfiy qadoqda yetkaziladi."}
              </p>
            </section>

            <div className="gsFeatureGrid is-two-col">
              <article className="gsInfoCard">
                <div className="gsInfoCardTop">
                  <span className="gsInfoCardIcon">
                    <Sparkles size={19} />
                  </span>
                  <div>
                    <h4 className="gsInfoCardTitle">
                      {isRu ? "Проверенные материалы" : isEn ? "Curated Fabrics" : "Saralangan matolar"}
                    </h4>
                    <p className="gsInfoCardText">
                      {isRu
                        ? "Мягкий хлопок, вискоза, шелк и нежное кружево."
                        : isEn
                        ? "Breathable cotton, silk, and soft delicate lace."
                        : "Teriga yoqimli paxta, ipak va nozik to‘rli modellar."}
                    </p>
                  </div>
                </div>
              </article>

              <article className="gsInfoCard">
                <div className="gsInfoCardTop">
                  <span className="gsInfoCardIcon">
                    <ShieldCheck size={19} />
                  </span>
                  <div>
                    <h4 className="gsInfoCardTitle">
                      {isRu ? "100% Конфиденциальность" : isEn ? "100% Discreet" : "100% Maxfiy qadoq"}
                    </h4>
                    <p className="gsInfoCardText">
                      {isRu
                        ? "Плотная нейтральная упаковка без описания содержимого."
                        : isEn
                        ? "Opaque, unbranded parcels with private content."
                        : "Tashqarisida mahsulot nomi yozilmaydigan yopiq qadoq."}
                    </p>
                  </div>
                </div>
              </article>

              <article className="gsInfoCard">
                <div className="gsInfoCardTop">
                  <span className="gsInfoCardIcon">
                    <Truck size={19} />
                  </span>
                  <div>
                    <h4 className="gsInfoCardTitle">
                      {isRu ? "BTS Почта по стране" : isEn ? "BTS Nationwide" : "BTS Pochta tarmog‘i"}
                    </h4>
                    <p className="gsInfoCardText">
                      {isRu
                        ? "Выдача в отделениях BTS, бесплатно от 600 000 сум."
                        : isEn
                        ? "BTS branch pickup nationwide; free over 600,000 UZS."
                        : "Butun O‘zbekiston bo‘ylab filiallar; 600 000+ so‘mda bepul."}
                    </p>
                  </div>
                </div>
              </article>

              <article className="gsInfoCard">
                <div className="gsInfoCardTop">
                  <span className="gsInfoCardIcon">
                    <Ticket size={19} />
                  </span>
                  <div>
                    <h4 className="gsInfoCardTitle">
                      {isRu ? "2% Кэшбэк и VIP клуб" : isEn ? "2% Cashback & VIP" : "2% Keshbek va VIP klub"}
                    </h4>
                    <p className="gsInfoCardText" style={{ fontVariantNumeric: "tabular-nums" }}>
                      {isRu
                        ? "Кэшбэк с каждого заказа и VIP статус от 2 000 000 сум."
                        : isEn
                        ? "Earn 2% back every order; VIP unlocks at 2,000,000 UZS."
                        : "Har xariddan 2% bonus va 2 000 000 so‘mdan VIP imtiyozlar."}
                    </p>
                  </div>
                </div>
              </article>
            </div>

            <section className="gsSection">
              <h4 className="gsSectionTitle">
                {isRu ? "Прямая связь с магазином" : isEn ? "Official Contacts" : "Rasmiy aloqa kanallari"}
              </h4>
              <div className="gsGroupCard">
                <a
                  href={tgHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="gsRowItem"
                  style={{ textDecoration: "none" }}
                >
                  <span className="gsRowLead">
                    <span className="gsSectionIcon">
                      <Send size={16} />
                    </span>
                    <span className="gsRowText">
                      <b className="gsRowTitle">
                        {isRu ? "Telegram канал" : isEn ? "Telegram Channel" : "Rasmiy Telegram kanal"}
                      </b>
                      <small className="gsRowDesc">{tgHandle}</small>
                    </span>
                  </span>
                  <ArrowUpRight size={17} color="var(--gs-text-muted)" />
                </a>

                <a
                  href={igHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="gsRowItem"
                  style={{ textDecoration: "none" }}
                >
                  <span className="gsRowLead">
                    <span className="gsSectionIcon">
                      <Sparkles size={16} />
                    </span>
                    <span className="gsRowText">
                      <b className="gsRowTitle">Instagram</b>
                      <small className="gsRowDesc">{igHandle}</small>
                    </span>
                  </span>
                  <ArrowUpRight size={17} color="var(--gs-text-muted)" />
                </a>

                <a
                  href={callCenterHref}
                  className="gsRowItem"
                  style={{ textDecoration: "none" }}
                >
                  <span className="gsRowLead">
                    <span className="gsSectionIcon">
                      <Phone size={16} />
                    </span>
                    <span className="gsRowText">
                      <b className="gsRowTitle">Call Center (24/7)</b>
                      <small className="gsRowDesc" style={{ fontVariantNumeric: "tabular-nums" }}>
                        {callCenterPhone}
                      </small>
                    </span>
                  </span>
                  <ArrowUpRight size={17} color="var(--gs-text-muted)" />
                </a>
              </div>
            </section>
          </div>
        </div>

        <footer className="gsModalFooter">
          <div className="gsFooterInner">
            <button type="button" className="gsPrimaryBtn" onClick={onClose}>
              {isRu ? "Закрыть" : isEn ? "Close" : "Yopish"}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
};
