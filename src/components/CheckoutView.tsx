import React, { useState, useEffect, useRef } from "react";
import { QrCode, TicketPercent, Check, X } from "lucide-react";
import type { CartItem, BtsBranch } from "../types";
import { BtsBranchPicker } from "./BtsBranchPicker";
import { formatColorName } from "../utils/colorHelpers";
import { type Language } from "../utils/translations";
import { extractAndNormalizePromoCode } from "../utils/qrPromoValidator";
import { QrCodeScannerModal } from "./QrCodeScannerModal";
import { resolvePublicMediaUrl } from "../utils/resolvePublicMediaUrl";

interface CheckoutViewProps {
  onBack: () => void;
  language?: Language;
  firstName: string;
  setFirstName: (v: string) => void;
  lastName: string;
  setLastName: (v: string) => void;
  birthDate: string;
  setBirthDate: (v: string) => void;
  phone: string;
  setPhone: (v: string) => void;
  phoneLoading: boolean;
  requestTelegramPhone: () => void;
  selectedBtsBranch: BtsBranch | null;
  onSelectBtsBranch: (branch: BtsBranch | null) => void;
  cart: CartItem[];
  total: number;
  subtotal?: number;
  deliveryFee?: number;
  formatPrice: (price: number) => string;
  showToast: (msg: string) => void;
  onProceedPayment: () => void;
  availableCashback?: number;
  useCashback?: boolean;
  onToggleCashback?: (val: boolean) => void;
  cashbackDiscount?: number;
  promo?: string;
  setPromo?: (v: string) => void;
  promoApplied?: boolean;
  promoDiscount?: number;
  promoLoading?: boolean;
  onApplyPromo?: (code?: string, source?: "manual" | "qr") => Promise<boolean> | void;
  onRemovePromo?: () => void;
}

export const CheckoutView: React.FC<CheckoutViewProps> = ({
  onBack,
  language = "uz",
  firstName,
  setFirstName,
  lastName,
  setLastName,
  birthDate,
  setBirthDate,
  phone,
  setPhone,
  phoneLoading,
  requestTelegramPhone,
  selectedBtsBranch,
  onSelectBtsBranch,
  cart,
  total,
  subtotal,
  deliveryFee = 0,
  formatPrice,
  showToast,
  onProceedPayment,
  availableCashback = 0,
  useCashback = false,
  onToggleCashback,
  cashbackDiscount = 0,
  promo = "",
  setPromo,
  promoApplied = false,
  promoDiscount = 0,
  promoLoading = false,
  onApplyPromo,
  onRemovePromo,
}) => {
  const isRu = language === "ru";
  const isEn = language === "en";
  const [showOrderSummary, setShowOrderSummary] = useState(false);
  const [isQrScannerOpen, setIsQrScannerOpen] = useState(false);
  const [promoInput, setPromoInput] = useState(promo || "");
  const [promoSource, setPromoSource] = useState<"manual" | "qr">("manual");
  const [birthDateDraft, setBirthDateDraft] = useState(() => {
    if (!birthDate) return "";
    const [year, month, day] = birthDate.split("-");
    return year && month && day ? `${day}.${month}.${year}` : "";
  });
  const prevPromoRef = useRef(promo);

  // Keep the visible date field synchronized with profile data.
  useEffect(() => {
    if (!birthDate) {
      setBirthDateDraft("");
      return;
    }
    const [year, month, day] = birthDate.split("-");
    if (year && month && day) setBirthDateDraft(`${day}.${month}.${year}`);
  }, [birthDate]);

  // Keep promoInput in sync with external promo updates (including reset after order)
  useEffect(() => {
    const prev = prevPromoRef.current;
    prevPromoRef.current = promo;
    if (promo !== prev) {
      setPromoInput(promo || "");
      if (!promo) setPromoSource("manual");
    }
  }, [promo]);

  const handleApplyPromo = async (codeToApply?: string) => {
    const targetCode = (codeToApply !== undefined ? codeToApply : promoInput).trim().toUpperCase();
    if (!targetCode) {
      showToast(isRu ? "Введите промокод" : isEn ? "Please enter promo code" : "Iltimos, promokodni kiriting");
      return;
    }
    if (setPromo) setPromo(targetCode);
    if (onApplyPromo) {
      await onApplyPromo(targetCode, promoSource);
    }
  };

  const handleScanSuccess = async (scannedPayload: string) => {
    const cleaned = extractAndNormalizePromoCode(scannedPayload);
    if (!cleaned) {
      showToast(
        isRu
          ? "Промокод в QR не найден"
          : isEn
          ? "No promo code found in QR"
          : "QR koddan promokod aniqlanmadi"
      );
      return;
    }
    setPromoSource("qr");
    setPromoInput(cleaned);
    if (setPromo) setPromo(cleaned);
    showToast(
      isRu
        ? `QR-код считан: ${cleaned}`
        : isEn
        ? `QR code scanned: ${cleaned}`
        : `QR kod o‘qildi: ${cleaned}`
    );
    if (onApplyPromo) {
      await onApplyPromo(cleaned, "qr");
    }
  };

  // Avtomatik ravishda profil ma'lumotlarini buyurtma rasmiylashtirish maydonlariga kiritish (Sync & Prefill)
  useEffect(() => {
    try {
      const authUserRaw = localStorage.getItem("guli_auth_user");
      let authUser: any = null;
      if (authUserRaw) {
        try {
          authUser = JSON.parse(authUserRaw);
        } catch {}
      }

      const userKey = authUser?.id || (window as any).Telegram?.WebApp?.initDataUnsafe?.user?.id;

      // 1. Ism va Familiya
      let fullName = authUser?.full_name || "";
      if (!fullName && userKey) {
        fullName = localStorage.getItem(`guli_name_${userKey}`) || "";
      }
      const storedFirstName = localStorage.getItem("guli_first_name") || "";
      const storedLastName = localStorage.getItem("guli_last_name") || "";

      if (fullName) {
        const parts = fullName.trim().split(/\s+/);
        if (!firstName && parts[0]) setFirstName(parts[0]);
        if (!lastName && parts.slice(1).join(" ")) setLastName(parts.slice(1).join(" "));
      } else {
        if (!firstName && storedFirstName) setFirstName(storedFirstName);
        if (!lastName && storedLastName) setLastName(storedLastName);
      }

      // 2. Telefon raqam
      let profilePhone = authUser?.phone || "";
      if (!profilePhone && userKey) {
        profilePhone = localStorage.getItem(`guli_phone_${userKey}`) || "";
      }
      if (!profilePhone) {
        profilePhone = localStorage.getItem("guli_phone") || "";
      }
      if (!phone && profilePhone) {
        const digits = profilePhone.replace(/\D/g, "");
        setPhone(digits ? `+998${digits.replace(/^998/, "").slice(-9)}` : "");
      }

      // 3. Tug'ilgan kun
      let profileDob = authUser?.birth_date || "";
      if (!profileDob && userKey) {
        profileDob = localStorage.getItem(`guli_dob_${userKey}`) || "";
      }
      if (!profileDob) {
        profileDob = localStorage.getItem("guli_birth_date") || "";
      }
      if (!birthDate && profileDob) {
        setBirthDate(profileDob);
      }

      // Real vaqtda profil yangilanishini tinglash
      const handleProfileUpdated = (ev: Event) => {
        const detail = (ev as CustomEvent)?.detail;
        if (detail) {
          if (detail.firstName) setFirstName(detail.firstName);
          if (detail.lastName) setLastName(detail.lastName);
          if (detail.phone) {
            const digits = String(detail.phone).replace(/\D/g, "");
            setPhone(digits ? `+998${digits.replace(/^998/, "").slice(-9)}` : "");
          }
          if (detail.birthDate) setBirthDate(detail.birthDate);
        }
      };
      window.addEventListener("guli_profile_updated", handleProfileUpdated);
      return () => {
        window.removeEventListener("guli_profile_updated", handleProfileUpdated);
      };
    } catch {}
  }, []);

  const isFormValid = Boolean(
    firstName.trim() &&
    phone.replace(/\D/g, "").replace(/^998/, "").length === 9 &&
    selectedBtsBranch?.code &&
    cart.length > 0
  );

  const handlePayClick = () => {
    if (!firstName.trim()) {
      showToast(isRu ? "Пожалуйста, введите ваше имя" : isEn ? "Please enter your name" : "Iltimos ismingizni kiriting");
      return;
    }
    if (phone.replace(/\D/g, "").replace(/^998/, "").length !== 9) {
      showToast(isRu ? "Введите полный номер телефона" : isEn ? "Enter the complete phone number" : "Telefon raqamining 9 ta raqamini to‘liq kiriting");
      return;
    }
    if (!selectedBtsBranch?.code) {
      showToast(isRu ? "Пожалуйста, выберите отделение BTS" : isEn ? "Please select a BTS branch" : "Iltimos, BTS Pochta filialini tanlang");
      return;
    }
    if (!cart.length) {
      showToast(isRu ? "Корзина пуста" : isEn ? "Cart is empty" : "Savat hali bo‘sh");
      return;
    }
    onProceedPayment();
  };

  const getMissingFieldsTip = () => {
    if (!cart.length) return isRu ? "Корзина пуста" : isEn ? "Cart is empty" : "Xarid savatingiz bo‘sh";
    const missing: string[] = [];
    if (!firstName.trim()) missing.push(isRu ? "Имя" : isEn ? "Name" : "Ism");
    if (phone.replace(/\D/g, "").replace(/^998/, "").length !== 9) missing.push(isRu ? "Телефон" : isEn ? "Phone" : "Telefon raqam");
    if (!selectedBtsBranch?.code) missing.push(isRu ? "Отделение BTS" : isEn ? "BTS branch" : "BTS filiali");
    if (missing.length === 0) return null;
    return isRu
      ? `Для перехода к оплате заполните: ${missing.join(", ")}`
      : isEn
      ? `To proceed to payment, please fill: ${missing.join(", ")}`
      : `To‘lovga o‘tish uchun to‘ldiring: ${missing.join(", ")}`;
  };

  const missingTip = getMissingFieldsTip();
  const deliveryEst = { badge: isRu ? "Доставка в отделение BTS" : isEn ? "Delivery to BTS branch" : "BTS filialiga yetkaziladi" };

  return (
    <main className="page checkoutPage modernCheckoutContainer notranslate" translate="no">
      {/* Top Bar with Back Button */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
        <button
          type="button"
          onClick={onBack}
          className="backButton"
          id="checkout-back-btn"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            background: "var(--bg-card-sub)",
            border: "1px solid var(--border-color)",
            padding: "8px 16px",
            borderRadius: "14px",
            fontSize: "13px",
            fontWeight: "750",
            color: "var(--text-main)",
            cursor: "pointer",
          }}
        >
          {isRu ? "← Назад в корзину" : isEn ? "← Back to Cart" : "← Savatga qaytish"}
        </button>

        <span aria-hidden="true" />
      </div>

      {/* Modern Page Header */}
      <div className="pageHeader" style={{ marginBottom: "16px" }}>
        <h1 style={{ fontSize: "23px", fontWeight: "900", margin: "4px 0", color: "var(--text-main)" }}>
          {isRu ? "Оформление заказа" : isEn ? "Checkout Order" : "Buyurtmani rasmiylashtirish"}
        </h1>
      </div>

      {/* Stepper Indicator */}
      <div
        className="checkoutStepper"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          background: "var(--bg-card)",
          border: "1px solid var(--border-color)",
          borderRadius: "16px",
          padding: "10px 14px",
          marginBottom: "16px",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span
            style={{
              width: 22,
              height: 22,
              borderRadius: "50%",
              background: firstName && phone ? "#10b981" : "var(--primary)",
              color: "#fff",
              fontSize: "11px",
              fontWeight: "800",
              display: "grid",
              placeItems: "center",
            }}
          >
            {firstName && phone ? "✓" : "1"}
          </span>
          <span style={{ fontSize: "12px", fontWeight: "750", color: "var(--text-main)" }}>
            {isRu ? "Данные" : isEn ? "Details" : "Ma’lumotlar"}
          </span>
        </div>

        <span style={{ color: "var(--border-color)", fontSize: "14px" }}>—</span>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span
            style={{
              width: 22,
              height: 22,
              borderRadius: "50%",
              background: selectedBtsBranch ? "#10b981" : "var(--bg-card-sub)",
              color: selectedBtsBranch ? "#fff" : "var(--text-muted)",
              fontSize: "11px",
              fontWeight: "800",
              display: "grid",
              placeItems: "center",
            }}
          >
            {selectedBtsBranch ? "✓" : "2"}
          </span>
          <span style={{ fontSize: "12px", fontWeight: "750", color: "var(--text-main)" }}>
            {isRu ? "Отделение BTS" : isEn ? "BTS Branch" : "BTS Pochta"}
          </span>
        </div>

        <span style={{ color: "var(--border-color)", fontSize: "14px" }}>—</span>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span
            style={{
              width: 22,
              height: 22,
              borderRadius: "50%",
              background: isFormValid ? "var(--primary)" : "var(--bg-card-sub)",
              color: isFormValid ? "#fff" : "var(--text-muted)",
              fontSize: "11px",
              fontWeight: "800",
              display: "grid",
              placeItems: "center",
            }}
          >
            3
          </span>
          <span style={{ fontSize: "12px", fontWeight: "750", color: "var(--text-main)" }}>
            {isRu ? "Оплата" : isEn ? "Payment" : "To‘lov"}
          </span>
        </div>
      </div>

      {/* Cart Summary Accordion */}
      {cart.length > 0 && (
        <div
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-color)",
            borderRadius: "18px",
            marginBottom: "16px",
            overflow: "hidden",
            boxShadow: "var(--shadow-sm)",
          }}
        >
          <button
            type="button"
            onClick={() => setShowOrderSummary(!showOrderSummary)}
            style={{
              width: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "13px 16px",
              background: "transparent",
              border: "none",
              cursor: "pointer",
              textAlign: "left",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: "18px" }}>🛍️</span>
              <div>
                <b style={{ fontSize: "13px", color: "var(--text-main)" }}>
                  {isRu
                    ? `Товары в корзине (${cart.reduce((acc, it) => acc + (it.quantity || 1), 0)} шт)`
                    : isEn
                    ? `Cart items (${cart.reduce((acc, it) => acc + (it.quantity || 1), 0)})`
                    : `Savatdagi mahsulotlar (${cart.reduce((acc, it) => acc + (it.quantity || 1), 0)} ta)`}
                </b>
                <span style={{ display: "block", fontSize: "11px", color: "var(--text-muted)" }}>
                  {formatPrice(total)} · {isRu ? "Нажмите для просмотра" : isEn ? "Click to view" : "Ko‘rish uchun bosing"}
                </span>
              </div>
            </div>
            <span
              style={{
                fontSize: "14px",
                color: "var(--text-muted)",
                transform: showOrderSummary ? "rotate(180deg)" : "none",
                transition: "transform 0.2s ease",
              }}
            >
              ▼
            </span>
          </button>

          {showOrderSummary && (
            <div style={{ borderTop: "1px solid var(--border-color)", padding: "12px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
              {cart.map((item, idx) => {
                const img = resolvePublicMediaUrl(item.product.image || item.product.images?.[0] || "") || "/placeholder.jpg";
                return (
                  <div key={idx} style={{ display: "flex", alignItems: "center", gap: 10, paddingBottom: 8, borderBottom: idx < cart.length - 1 ? "1px dashed var(--border-color)" : "none" }}>
                    <img
                      src={img}
                      alt={item.product.name}
                      style={{ width: 44, height: 44, borderRadius: 10, objectFit: "cover", flexShrink: 0, border: "1px solid var(--border-color)" }}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = "/placeholder.jpg";
                      }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <h4 style={{ margin: 0, fontSize: "12.5px", fontWeight: "750", color: "var(--text-main)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {item.product.name}
                      </h4>
                      <div style={{ fontSize: "11px", color: "var(--text-muted)", display: "flex", gap: 6, flexWrap: "wrap", marginTop: 2 }}>
                        {item.size && <span>{isRu ? "Размер:" : isEn ? "Size:" : "O‘lcham:"} <b>{item.size}</b></span>}
                        {item.color && <span>{isRu ? "Цвет:" : isEn ? "Color:" : "Rang:"} <b>{formatColorName(item.color)}</b></span>}
                        <span>× {item.quantity}</span>
                      </div>
                    </div>
                    <b style={{ fontSize: "13px", color: "var(--primary)", flexShrink: 0 }}>
                      {formatPrice(item.product.price * item.quantity)}
                    </b>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Step 1: Personal Info Card */}
      <div
        className="checkoutCard modernCard"
        style={{
          background: "var(--bg-card)",
          border: "1px solid var(--border-color)",
          borderRadius: "20px",
          padding: "18px 16px",
          marginBottom: "14px",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        <div className="cardTitle" style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: "12px",
              background: "linear-gradient(135deg, rgba(189,82,106,0.18), rgba(189,82,106,0.06))",
              color: "var(--primary)",
              display: "grid",
              placeItems: "center",
              fontSize: "16px",
              flexShrink: 0,
            }}
          >
            👤
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: "15px", fontWeight: "850", color: "var(--text-main)" }}>
              {isRu ? "Личные данные" : isEn ? "Personal Information" : "Shaxsiy ma’lumotlar"}
            </h3>
          </div>
        </div>

        {/* First and Last Name */}
        <div className="twoInputs" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
          <div>
            <label style={{ fontSize: "11px", color: "var(--text-muted)", fontWeight: 750, display: "block", marginBottom: 5 }}>
              {isRu ? "Имя" : isEn ? "First Name" : "Ism"} <span style={{ color: "#e11d48" }}>*</span>
            </label>
            <input
              className="input full"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder={isRu ? "Ваше имя (например: Малика)" : isEn ? "Your first name (e.g. Malika)" : "Ismingiz (masalan: Malika)"}
              style={{
                width: "100%",
                padding: "11px 12px",
                borderRadius: "13px",
                border: "1px solid var(--border-input)",
                background: "var(--bg-input)",
                color: "var(--text-main)",
                fontSize: "13px",
                boxSizing: "border-box",
              }}
            />
          </div>
          <div>
            <label style={{ fontSize: "11px", color: "var(--text-muted)", fontWeight: 750, display: "block", marginBottom: 5 }}>
              {isRu ? "Фамилия" : isEn ? "Last Name" : "Familiya"}
            </label>
            <input
              className="input full"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              placeholder={isRu ? "Ваша фамилия" : isEn ? "Your last name" : "Familiyangiz"}
              style={{
                width: "100%",
                padding: "11px 12px",
                borderRadius: "13px",
                border: "1px solid var(--border-input)",
                background: "var(--bg-input)",
                color: "var(--text-main)",
                fontSize: "13px",
                boxSizing: "border-box",
              }}
            />
          </div>
        </div>

        {/* Birth Date */}
        <div style={{ marginBottom: 12 }}>
          <label style={{ fontSize: "11px", color: "var(--text-muted)", fontWeight: 750, display: "block", marginBottom: 5 }}>
            {isRu ? "🎂 Дата рождения" : isEn ? "🎂 Date of Birth" : "🎂 Tug‘ilgan sana"}
          </label>
          <input
            className="input full"
            type="text"
            inputMode="numeric"
            autoComplete="bday"
            value={birthDateDraft}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, "").slice(0, 8);
              const formatted = digits.length > 4
                ? `${digits.slice(0, 2)}.${digits.slice(2, 4)}.${digits.slice(4)}`
                : digits.length > 2
                ? `${digits.slice(0, 2)}.${digits.slice(2)}`
                : digits;
              setBirthDateDraft(formatted);
              if (digits.length !== 8) {
                setBirthDate("");
                return;
              }
              const day = Number(digits.slice(0, 2));
              const month = Number(digits.slice(2, 4));
              const year = Number(digits.slice(4, 8));
              const parsed = new Date(year, month - 1, day);
              const valid = year >= 1900 && year <= new Date().getFullYear() &&
                parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === day;
              setBirthDate(valid ? `${digits.slice(4, 8)}-${digits.slice(2, 4)}-${digits.slice(0, 2)}` : "");
            }}
            placeholder={isRu ? "ДД.ММ.ГГГГ" : isEn ? "DD.MM.YYYY" : "KK.OO.YYYY"}
            maxLength={10}
            style={{
              width: "100%",
              padding: "11px 12px",
              borderRadius: "13px",
              border: "1px solid var(--border-input)",
              background: "var(--bg-input)",
              color: "var(--text-main)",
              fontSize: "13px",
              boxSizing: "border-box",
            }}
          />
        </div>

        {/* Phone Number */}
        <div>
          <label style={{ fontSize: "11px", color: "var(--text-muted)", fontWeight: 750, display: "block", marginBottom: 5 }}>
            {isRu ? "📱 Номер телефона" : isEn ? "📱 Phone Number" : "📱 Telefon raqami"} <span style={{ color: "#e11d48" }}>*</span>
          </label>
          <div style={{ display: "flex", alignItems: "center", width: "100%", borderRadius: "13px", border: "1px solid var(--border-input)", background: "var(--bg-input)", boxSizing: "border-box" }}>
            <span style={{ padding: "11px 0 11px 12px", color: "var(--text-main)", fontSize: "13px", fontWeight: 700, whiteSpace: "nowrap" }}>+998</span>
            <input
              className="input full"
              value={phone.replace(/\D/g, "").replace(/^998/, "").slice(-9)}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, "").slice(0, 9);
                setPhone(digits ? `+998${digits}` : "");
              }}
              placeholder="90 123 45 67"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              maxLength={9}
              style={{
                flex: 1,
                minWidth: 0,
                padding: "11px 12px",
                border: "none",
                outline: "none",
                background: "transparent",
                color: "var(--text-main)",
                fontSize: "13px",
                boxSizing: "border-box",
              }}
            />
          </div>

          <button
            type="button"
            className="phoneAutoButton"
            onClick={requestTelegramPhone}
            disabled={phoneLoading}
            style={{
              width: "100%",
              marginTop: "8px",
              padding: "10px 14px",
              borderRadius: "13px",
              background: "var(--phone-btn-bg)",
              border: "1px solid var(--phone-btn-border)",
              color: "var(--phone-btn-color)",
              fontSize: "12px",
              fontWeight: "750",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
            }}
          >
            {phoneLoading ? (
              <>{isRu ? "⏳ Получаем из Telegram…" : isEn ? "⏳ Fetching from Telegram…" : "⏳ Telegramdan olinmoqda…"}</>
            ) : phone ? (
              <>{isRu ? "✓ Обновить номер из Telegram" : isEn ? "✓ Update Telegram phone" : "✓ Telegram raqamini yangilash"}</>
            ) : (
              <>{isRu ? "📱 Получить номер из Telegram" : isEn ? "📱 Auto-get phone from Telegram" : "📱 Telegram raqamimni avtomatik olish"}</>
            )}
          </button>
        </div>
      </div>

      {/* Step 2: BTS Branch Delivery */}
      <BtsBranchPicker
        language={language}
        selectedBranch={selectedBtsBranch}
        onSelect={onSelectBtsBranch}
      />

      {/* Promo Code & Voucher Section — Guli Market Signature Style */}
      <div className="checkoutCard guliPromoCard">
        <div className="guliPromoHeader">
          <div className="guliPromoIconWrap" aria-hidden="true">
            <TicketPercent size={17} strokeWidth={2.1} />
          </div>
          <h3 className="guliPromoTitle">
            {isRu ? "Промокод" : isEn ? "Promo code" : "Promokod"}
          </h3>
        </div>

        <div className="guliPromoRow">
          <div className={`guliPromoInputWrap ${promoApplied ? "is-applied" : ""}`}>
            <input
              type="text"
              className="guliPromoInput"
              value={promoInput}
              onChange={(e) => {
                const val = e.target.value.toUpperCase();
                setPromoSource("manual");
                setPromoInput(val);
                if (promoApplied && onRemovePromo) {
                  onRemovePromo();
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !promoLoading) {
                  e.preventDefault();
                  handleApplyPromo(promoInput);
                }
              }}
              placeholder={isRu ? "Промокод" : isEn ? "Promo code" : "Promokod"}
              maxLength={40}
              aria-label={isRu ? "Промокод" : isEn ? "Promo code" : "Promokod"}
            />
            <button
              type="button"
              id="checkout-qr-scanner-btn"
              className="guliPromoQrBtn"
              onClick={() => setIsQrScannerOpen(true)}
              title={isRu ? "Сканировать QR" : isEn ? "Scan QR" : "QR skaner"}
              aria-label={isRu ? "Сканировать QR" : isEn ? "Scan QR" : "QR skaner"}
            >
              <QrCode size={18} />
            </button>
          </div>

          <button
            type="button"
            className={`guliPromoApplyBtn ${
              promoApplied ? "is-applied" : promoInput.trim() ? "is-ready" : ""
            }`}
            onClick={() => handleApplyPromo(promoInput)}
            disabled={promoLoading || !promoInput.trim()}
          >
            {promoLoading ? (
              "…"
            ) : promoApplied ? (
              <>
                <Check size={15} strokeWidth={2.5} />
                <span>{isRu ? "Применён" : isEn ? "Applied" : "Qo‘llandi"}</span>
              </>
            ) : (
              <span>{isRu ? "Применить" : isEn ? "Apply" : "Qo‘llash"}</span>
            )}
          </button>
        </div>

        {promoApplied && promoDiscount > 0 && (
          <div className="guliPromoAppliedBar">
            <span className="guliPromoAppliedText">
              <Check size={14} strokeWidth={2.5} />
              <strong>{promoInput || promo}</strong>
              <span aria-hidden="true">·</span>
              <b>−{formatPrice(promoDiscount)}</b>
            </span>
            <button
              type="button"
              className="guliPromoRemoveBtn"
              onClick={() => {
                setPromoSource("manual");
                if (onRemovePromo) onRemovePromo();
                setPromoInput("");
              }}
              aria-label={isRu ? "Удалить промокод" : isEn ? "Remove promo code" : "Promokodni bekor qilish"}
              title={isRu ? "Удалить" : isEn ? "Remove" : "Bekor qilish"}
            >
              <X size={14} />
            </button>
          </div>
        )}
      </div>

      {/* Real Cashback Spending Section */}
      <div
        className="checkoutCard cashbackCard"
        style={{
          background: "var(--bg-card)",
          border: "1px solid var(--border-color)",
          borderRadius: "20px",
          padding: "16px 18px",
          marginBottom: "16px",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: "12px",
                background: "linear-gradient(135deg, rgba(234, 179, 8, 0.2), rgba(202, 138, 4, 0.1))",
                color: "#ca8a04",
                display: "grid",
                placeItems: "center",
                fontSize: "18px",
                flexShrink: 0,
              }}
            >
              💎
            </div>
            <div>
              <div style={{ fontSize: "14px", fontWeight: 800, color: "var(--text-main)" }}>
                {isRu ? "Использовать кешбэк" : isEn ? "Use Cashback" : "Keshbekdan foydalanish"}
              </div>
              <div style={{ fontSize: "11.5px", color: "var(--text-muted)", marginTop: "2px" }}>
                {isRu ? "Доступный кешбэк:" : isEn ? "Available cashback:" : "Mavjud keshbek:"} <b style={{ color: "#ca8a04", fontWeight: 800 }}>{formatPrice(availableCashback)}</b>
              </div>
            </div>
          </div>

          <label
            style={{
              position: "relative",
              display: "inline-block",
              width: "46px",
              height: "26px",
              cursor: availableCashback > 0 ? "pointer" : "not-allowed",
              opacity: availableCashback > 0 ? 1 : 0.5,
            }}
          >
            <input
              type="checkbox"
              disabled={availableCashback <= 0}
              checked={Boolean(useCashback && availableCashback > 0)}
              onChange={(e) => {
                if (onToggleCashback) onToggleCashback(e.target.checked);
              }}
              style={{ opacity: 0, width: 0, height: 0 }}
            />
            <span
              style={{
                position: "absolute",
                inset: 0,
                backgroundColor: (useCashback && availableCashback > 0) ? "var(--primary, #e11d48)" : "var(--border-color, #cbd5e1)",
                borderRadius: "34px",
                transition: "0.2s",
              }}
            >
              <span
                style={{
                  position: "absolute",
                  height: "20px",
                  width: "20px",
                  left: (useCashback && availableCashback > 0) ? "23px" : "3px",
                  bottom: "3px",
                  backgroundColor: "#ffffff",
                  borderRadius: "50%",
                  transition: "0.2s",
                  boxShadow: "0 2px 4px rgba(0,0,0,0.2)",
                }}
              />
            </span>
          </label>
        </div>

        {useCashback && availableCashback > 0 ? (
          <div
            style={{
              marginTop: "12px",
              padding: "8px 12px",
              backgroundColor: "rgba(16, 185, 129, 0.1)",
              borderRadius: "12px",
              border: "1px solid rgba(16, 185, 129, 0.25)",
              color: "#059669",
              fontSize: "12px",
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <span>{isRu ? "✓ Скидка кешбэком применена" : isEn ? "✓ Cashback discount applied" : "✓ Keshbek chegirmasi qo‘llandi"}</span>
            <span>−{formatPrice(cashbackDiscount)}</span>
          </div>
        ) : availableCashback > 0 ? (
          <div style={{ marginTop: "10px", fontSize: "11px", color: "var(--text-muted)" }}>
            {isRu
              ? `💡 При включении кешбэка с суммы заказа будет списано ${formatPrice(cashbackDiscount || availableCashback)}.`
              : isEn
              ? `💡 Enabling cashback will deduct ${formatPrice(cashbackDiscount || availableCashback)} from your order.`
              : `💡 Keshbekni yoqsangiz, buyurtma summasidan ${formatPrice(cashbackDiscount || availableCashback)} chegirib tashlanadi.`}
          </div>
        ) : null}
      </div>

      {/* Summary Calculations Card */}
      <div
        style={{
          background: "var(--bg-card)",
          border: "1px solid var(--border-color)",
          borderRadius: "20px",
          padding: "16px 18px",
          marginBottom: "16px",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", color: "var(--text-muted)", marginBottom: 8 }}>
          <span>{isRu ? "Стоимость товаров:" : isEn ? "Items total:" : "Mahsulotlar qiymati:"}</span>
          <b style={{ color: "var(--text-main)" }}>{formatPrice(subtotal || total)}</b>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", color: "var(--text-muted)", marginBottom: 8 }}>
          <span>{isRu ? "Служба доставки:" : isEn ? "Delivery service:" : "Yetkazib berish xizmati:"}</span>
          <b style={{ color: deliveryFee && deliveryFee > 0 ? "var(--text-main)" : "var(--success-badge-color, #059669)" }}>
            {deliveryFee && deliveryFee > 0
              ? formatPrice(deliveryFee)
              : isRu
              ? "Бесплатно (от 600 000 сум)"
              : isEn
              ? "Free (from 600,000 UZS)"
              : "Bepul (600 000+ so‘m)"}
          </b>
        </div>

        {Boolean(promoApplied && promoDiscount && promoDiscount > 0) && (
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", color: "var(--primary)", marginBottom: 8, fontWeight: 700 }}>
            <span>{isRu ? "🎟️ Скидка по промокоду:" : isEn ? "🎟️ Promo discount:" : "🎟️ Promokod chegirmasi:"}</span>
            <b>−{formatPrice(promoDiscount)}</b>
          </div>
        )}

        {Boolean(useCashback && cashbackDiscount && cashbackDiscount > 0) && (
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", color: "var(--success-badge-color, #059669)", marginBottom: 8, fontWeight: 700 }}>
            <span>{isRu ? "💎 Скидка через кешбэк:" : isEn ? "💎 Cashback discount:" : "💎 Keshbek orqali chegirma:"}</span>
            <b>−{formatPrice(cashbackDiscount)}</b>
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "12px", color: "var(--text-muted)", marginBottom: 10, background: "var(--bg-card-sub)", padding: "7px 10px", borderRadius: "10px" }}>
          <span>{isRu ? "🕒 Срок доставки:" : isEn ? "🕒 Delivery time:" : "🕒 Yetkazib berish muddati:"}</span>
          <b style={{ color: "var(--primary)", fontWeight: 700 }}>{deliveryEst.badge}</b>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            paddingTop: 12,
            borderTop: "1px dashed var(--border-color)",
          }}
        >
          <div>
            <span style={{ fontSize: "12px", color: "var(--text-muted)", display: "block" }}>
              {isRu ? "Итого к оплате:" : isEn ? "Total payment:" : "Jami to‘lov miqdori:"}
            </span>
            <b style={{ fontSize: "21px", color: "var(--primary)", fontWeight: "900" }}>
              {formatPrice(total)}
            </b>
          </div>

          <span
            style={{
              fontSize: "11px",
              color: (!deliveryFee || deliveryFee === 0) ? "var(--success-badge-color, #059669)" : "var(--amber-badge-color, #b45309)",
              background: (!deliveryFee || deliveryFee === 0) ? "var(--success-badge-bg, rgba(16,185,129,0.1))" : "var(--amber-badge-bg, #fef3c7)",
              border: (!deliveryFee || deliveryFee === 0) ? "1px solid rgba(16,185,129,0.2)" : "1px solid rgba(245,158,11,0.25)",
              padding: "4px 8px",
              borderRadius: "8px",
              fontWeight: "750",
            }}
          >
            {(!deliveryFee || deliveryFee === 0)
              ? (isRu ? "✓ Доставка бесплатная" : isEn ? "✓ Free Delivery" : "✓ Yetkazib berish bepul")
              : (isRu ? "Бесплатно от 600 000 сум" : isEn ? "Free from 600,000 UZS" : "600 000+ so‘mda bepul")}
          </span>
        </div>
      </div>

      {/* Step 3: Payment Method Card (at the bottom) */}
      <div
        className="checkoutCard modernCard"
        style={{
          background: "var(--bg-card)",
          border: "1px solid var(--border-color)",
          borderRadius: "20px",
          padding: "18px 16px",
          marginBottom: "16px",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        <div className="cardTitle" style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: "12px",
              background: "linear-gradient(135deg, rgba(16,185,129,0.18), rgba(16,185,129,0.06))",
              color: "#059669",
              display: "grid",
              placeItems: "center",
              fontSize: "16px",
              flexShrink: 0,
            }}
          >
            💳
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: "15px", fontWeight: "850", color: "var(--text-main)" }}>
              {isRu ? "Способ оплаты (Uzcard / Humo)" : isEn ? "Payment Method (Uzcard / Humo)" : "To‘lov usuli (Uzcard / Humo)"}
            </h3>
          </div>
        </div>

        <div
          className="paymentOptionVibrant"
          onClick={handlePayClick}
          style={{
            cursor: isFormValid ? "pointer" : "not-allowed",
            opacity: isFormValid ? 1 : 0.75,
          }}
        >
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: "14px",
              background: "var(--primary-gradient)",
              color: "#ffffff",
              display: "grid",
              placeItems: "center",
              fontSize: "22px",
              flexShrink: 0,
              boxShadow: "0 4px 10px rgba(189,82,106,0.3)",
            }}
          >
            💳
          </div>

          <div style={{ flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <b style={{ fontSize: "14px", color: "var(--text-main)" }}>
                {isRu ? "Пластиковая карта (Uzcard / Humo)" : isEn ? "Bank Card (Uzcard / Humo)" : "Plastik karta (Uzcard / Humo)"}
              </b>
              <span
                style={{
                  fontSize: "10px",
                  fontWeight: "800",
                  color: "var(--success-badge-color, #059669)",
                  background: "var(--success-badge-bg, rgba(16,185,129,0.12))",
                  padding: "2px 6px",
                  borderRadius: "6px",
                }}
              >
                {isRu ? "Выбрано" : isEn ? "Selected" : "Tanlangan"}
              </span>
            </div>
          </div>

          <div
            style={{
              width: 24,
              height: 24,
              borderRadius: "50%",
              background: "var(--primary)",
              color: "#ffffff",
              display: "grid",
              placeItems: "center",
              fontSize: "12px",
              fontWeight: "900",
              flexShrink: 0,
            }}
          >
            ✓
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, padding: "8px 12px", borderRadius: "12px", background: "var(--bg-card-sub)", fontSize: "11px", color: "var(--text-muted)" }}>
          <span>🛡️</span>
          <span>
            {isRu
              ? "Платежи защищены 256-битным SSL шифрованием и полностью безопасны."
              : isEn
              ? "Payments are fully secured with 256-bit SSL encryption."
              : "To‘lovlar 256-bitli SSL orqali to‘liq himoyalangan va xavfsiz."}
          </span>
        </div>
      </div>

      {/* Validation Hint (if not valid) */}
      {missingTip && (
        <div
          style={{
            marginBottom: 12,
            padding: "10px 14px",
            borderRadius: "14px",
            background: "rgba(225, 29, 72, 0.12)",
            border: "1px solid rgba(225, 29, 72, 0.25)",
            color: "var(--primary)",
            fontSize: "11.5px",
            fontWeight: "750",
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <span>⚠️</span>
          <span>{missingTip}</span>
        </div>
      )}

      {/* QR Code Camera Scanner Modal */}
      <QrCodeScannerModal
        isOpen={isQrScannerOpen}
        onClose={() => setIsQrScannerOpen(false)}
        onScanSuccess={handleScanSuccess}
        language={language}
      />
    </main>
  );
};
