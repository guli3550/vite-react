import { useState, useEffect } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  HeartHandshake,
  MessageCircle,
  Phone,
  PhoneCall,
  Upload,
  X,
} from "lucide-react";
import { getApiBaseUrl } from "../lib/apiOrigin";
import { type Language, getTranslation } from "../utils/translations";
import { playTapSound, triggerHaptic } from "../utils/soundEffects";
import { copyToClipboard } from "../utils/clipboard";
import { validateAvatarFile } from "../utils/profileMetrics";
import "./SettingsPages.css";

const API_URL = getApiBaseUrl();

type HelpSupportModalProps = {
  language: Language;
  onClose: () => void;
  onOpenChat: () => void;
  onShowToast: (msg: string) => void;
  initialStep?: "none" | "details";
  telegramUser?: any;
};

export function HelpSupportModal({
  language,
  onClose,
  onOpenChat,
  onShowToast,
  initialStep = "none",
  telegramUser,
}: HelpSupportModalProps) {
  const t = (key: any) => getTranslation(key, language);
  const isRu = language === "ru";
  const isEn = language === "en";

  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [supportStep, setSupportStep] = useState<"none" | "details" | "upload" | "thanks">(
    initialStep
  );
  const [receiptPhoto, setReceiptPhoto] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [phoneCopied, setPhoneCopied] = useState(false);
  const [cardCopied, setCardCopied] = useState(false);

  const [cardRotate, setCardRotate] = useState({ x: 0, y: 0 });
  const [shinePos, setShinePos] = useState({ x: 50, y: 50 });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const card = e.currentTarget;
    const rect = card.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const centerX = rect.width / 2;
    const centerY = rect.height / 2;
    setCardRotate({
      x: -(y - centerY) / 8,
      y: (x - centerX) / 8,
    });
    setShinePos({
      x: (x / rect.width) * 100,
      y: (y / rect.height) * 100,
    });
  };

  const handleMouseLeave = () => {
    setCardRotate({ x: 0, y: 0 });
    setShinePos({ x: 50, y: 50 });
  };

  const handleReceiptChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const validationError = validateAvatarFile(file, language);
    if (validationError) {
      setUploadError(validationError);
      return;
    }

    setUploadError(null);
    setIsUploading(true);
    const reader = new FileReader();
    reader.onload = async () => {
      const base64Data = String(reader.result || "");
      setReceiptPhoto(base64Data);

      try {
        const res = await fetch(`${API_URL}/api/contributions`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            telegram_id: telegramUser?.id ? String(telegramUser.id) : "Noma’lum",
            first_name:
              [telegramUser?.first_name, telegramUser?.last_name].filter(Boolean).join(" ") ||
              "Mijoz",
            username: telegramUser?.username || "",
            receipt_photo: base64Data,
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || json.success === false) {
          throw new Error(json.error || "Upload failed");
        }
        onShowToast(
          isRu
            ? "✓ Спасибо за вашу поддержку!"
            : isEn
            ? "✓ Thank you for your support!"
            : "✓ Qo‘llab-quvvatlashingiz uchun rahmat!"
        );
        setSupportStep("thanks");
        triggerHaptic();
        playTapSound();
      } catch {
        setUploadError(
          isRu
            ? "Не удалось отправить чек. Проверьте интернет и попробуйте снова."
            : isEn
            ? "Could not upload receipt. Please check your connection and retry."
            : "Chekni yuborib bo‘lmadi. Internetni tekshirib qayta urinib ko‘ring."
        );
      } finally {
        setIsUploading(false);
      }
    };
    reader.onerror = () => {
      setIsUploading(false);
      setUploadError(
        isRu
          ? "Ошибка чтения файла."
          : isEn
          ? "Could not read selected file."
          : "Tanlangan faylni o‘qib bo‘lmadi."
      );
    };
    reader.readAsDataURL(file);
  };

  const callCenterPhone = localStorage.getItem("guli_callcenter_phone") || "+998 90 581 11 17";
  const CALL_CENTER_RAW = callCenterPhone.replace(/\s+/g, "");
  const CALL_CENTER_FORMATTED = callCenterPhone;

  const supportCardNumber =
    localStorage.getItem("guli_support_card_number") ||
    localStorage.getItem("guli_payment_card_number") ||
    "9860 1766 1229 1557";
  const supportCardHolder =
    localStorage.getItem("guli_support_card_holder") ||
    localStorage.getItem("guli_payment_card_holder") ||
    "X.Yusufaliyev";

  const handleCopyNumber = async () => {
    await copyToClipboard(CALL_CENTER_RAW);
    setPhoneCopied(true);
    onShowToast(`✓ ${t("copied")}: ${CALL_CENTER_FORMATTED}`);
    setTimeout(() => setPhoneCopied(false), 2000);
  };

  const faqs = [
    {
      q: isRu
        ? "Как работает доставка через BTS Почту и сколько она стоит?"
        : isEn
        ? "How does BTS delivery work and what does it cost?"
        : "BTS Pochta orqali yetkazib berish muddati va narxi qancha?",
      a: isRu
        ? "При оформлении заказа вы выбираете ближайшее отделение BTS Почты по всему Узбекистану. Срок доставки: по Коканду — 1 рабочий день; Ташкент, Андижан, Наманган, Фергана — 3 рабочих дня; другие регионы — 5 рабочих дней. Для заказов от 600 000 сум доставка бесплатная (до 600 000 сум — 20 000 сум)."
        : isEn
        ? "At checkout, choose the nearest BTS Pochta branch across Uzbekistan. Delivery takes 1 business day inside Kokand, 3 business days to Tashkent, Andijan, Namangan, and Fergana, and 5 business days to other regions. Orders from 600,000 UZS ship free (20,000 UZS under 600,000 UZS)."
        : "Buyurtma rasmiylashtirishda o‘zingizga eng yaqin BTS Pochta filialini tanlaysiz. Muddat: Qo‘qon ichida — 1 ish kuni; Toshkent, Andijon, Namangan va Farg‘ona — 3 ish kuni; Voha va boshqa viloyatlarga — 5 ish kuni. 600 000 so‘mdan yuqori buyurtmalarda yetkazib berish bepul, ungacha standart 20 000 so‘m.",
    },
    {
      q: isRu
        ? "Как точно подобрать размер белья и пижамы?"
        : isEn
        ? "How do I choose the exact lingerie or sleepwear size?"
        : "Ichki kiyim va pijama o‘lchamini qanday aniq tanlayman?",
      a: isRu
        ? "В карточке каждого товара указаны доступные размеры (70B–85C, XS–XL). В разделе «Настройки → Таблица размеров» доступен калькулятор: введите обхват под грудью и груди (или талии и бедер), чтобы сразу узнать подходящий размер, либо напишите нам в GULI Chat."
        : isEn
        ? "Every product page lists exact available sizes (70B–85C, XS–XL). Open 'Settings → Size Guide' to use our interactive size calculator with your measurements in cm, or message an advisor directly in GULI Chat."
        : "Har bir mahsulot sahifasida mavjud o‘lchamlar (70B–85C, XS–XL) ko‘rsatilgan. «Sozlamalar → O‘lchamlar jadvali» bo‘limidagi o‘lcham kalkulyatoriga sm ko‘rsatkichlaringizni kiritib aniq o‘lchamingizni bilishingiz yoki GULI Chatda maslahat olishingiz mumkin.",
    },
    {
      q: isRu
        ? "Как оплатить заказ и как начисляется 2% кэшбэк?"
        : isEn
        ? "How do payment, receipt verification, and 2% cashback work?"
        : "To‘lov qanday qilinadi va 2% keshbek hamda promokodlar qanday ishlaydi?",
      a: isRu
        ? "Вы можете перевести оплату через Click, Payme, Uzum Bank или Beepul на официальную карту Uzcard / Humo и прикрепить чек — администратор подтверждает его в течение 2–4 часов. С каждой подтвержденной покупки автоматически начисляется 2% кэшбэка, а также действуют промокоды и QR-сканер в корзине."
        : isEn
        ? "Pay via any app (Click, Payme, Uzum Bank, Beepul) to the official Uzcard / Humo card and upload your receipt — admin verifies it within 2–4 hours. Every verified purchase earns 2% real cashback usable on future orders, plus promo codes and QR scanning work at checkout."
        : "Click, Payme, Uzum Bank yoki Beepul ilovalari orqali rasmiy Uzcard / Humo kartasiga o‘tkazma qilib chek yuklaysiz — admin chekni 2–4 soat ichida tasdiqlaydi. Tasdiqlangan xariddan 2% real keshbek yig‘iladi va keyingi buyurtmalarda chegirma sifatida ishlatiladi; shuningdek savat va to‘lovda promokod hamda QR-skaner ishlaydi.",
    },
    {
      q: isRu
        ? "Гарантируется ли конфиденциальность и возможен ли обмен?"
        : isEn
        ? "Is packaging discreet and can items be exchanged?"
        : "Qadoq maxfiyligi va mahsulotni almashtirish shartlari qanday?",
      a: isRu
        ? "Все заказы отправляются в полностью непрозрачной нейтральной упаковке без указания содержимого. Если размер не подошел или обнаружен брак, обратитесь в GULI Chat или Call Center в течение 24 часов с момента получения — при сохранении бирки и заводской упаковки мы оформим обмен."
        : isEn
        ? "All lingerie orders ship in opaque, unbranded packaging without listing contents outside. If you need a size exchange or notice a defect, contact GULI Chat or our Call Center within 24 hours of delivery with tags and original packaging intact."
        : "Barcha buyurtmalar tashqarisida mazmuni ko‘rsatilmaydigan shaffof bo‘lmagan maxfiy qadoqda yuboriladi. O‘lcham mos kelmasa yoki nuqson aniqlansa, qabul qilinganidan 24 soat ichida birkasi va qadog‘i buzilmagan holda GULI Chat yoki Call Center orqali almashtirish uchun murojaat qilishingiz mumkin.",
    },
  ];

  return (
    <div
      className="gsModalOverlay is-fullscreen"
      onMouseDown={onClose}
      id="help-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-modal-title"
    >
      <div
        className="gsModalCard"
        onMouseDown={(e) => e.stopPropagation()}
        id="help-modal-card"
      >
        {supportStep !== "none" ? (
          <>
            <header className="gsModalHeader">
              <div className="gsHeaderInner">
                <div className="gsHeaderLead">
                  <button
                    type="button"
                    className="gsIconBtn"
                    onClick={() => {
                      setUploadError(null);
                      if (supportStep === "upload") setSupportStep("details");
                      else setSupportStep("none");
                    }}
                    aria-label={t("back")}
                  >
                    <ArrowLeft size={18} strokeWidth={2.2} />
                  </button>
                  <div className="gsHeaderTitles">
                    <span className="gsEyebrow">GULI MARKET</span>
                    <h2 id="help-modal-title">
                      {isRu
                        ? "Поддержка проекта"
                        : isEn
                        ? "Support GULI"
                        : "Loyihani qo‘llab-quvvatlash"}
                    </h2>
                  </div>
                </div>
                <button
                  type="button"
                  className="gsIconBtn"
                  onClick={onClose}
                  aria-label={t("close")}
                  id="help-close-btn"
                >
                  <X size={18} strokeWidth={2.2} />
                </button>
              </div>
            </header>

            <div className="gsModalBody">
              <div className="gsBodyInner">
                {supportStep === "thanks" ? (
                  <div className="gsGroupCard is-padded" style={{ textAlign: "center", padding: "28px 20px" }}>
                    <div
                      style={{
                        width: "60px",
                        height: "60px",
                        borderRadius: "50%",
                        background: "var(--gs-success-bg)",
                        border: "1px solid var(--gs-success-border)",
                        color: "var(--gs-success)",
                        display: "grid",
                        placeItems: "center",
                        margin: "0 auto 14px",
                      }}
                    >
                      <CheckCircle2 size={28} strokeWidth={2.2} />
                    </div>
                    <h3 style={{ fontSize: "20px", fontWeight: 850, margin: "0 0 10px", color: "var(--gs-text)" }}>
                      {isRu
                        ? "Спасибо за вашу поддержку!"
                        : isEn
                        ? "Thank you for your kindness!"
                        : "Minnatdorchilik bildiramiz!"}
                    </h3>
                    <p className="gsIntroText" style={{ maxWidth: "46ch", margin: "0 auto" }}>
                      {isRu
                        ? "Искренне благодарим вас за вклад в развитие сервиса GULI Market. Ваша поддержка помогает нам делать доставку быстрее, а сервис — удобнее."
                        : isEn
                        ? "Thank you sincerely for supporting GULI Market. Your contribution helps us keep improving delivery speed and boutique care."
                        : "GULI Market loyihasi va jamoasini qo‘llab-quvvatlaganingiz uchun samimiy rahmat. Sizning e’tiboringiz xizmat sifatini yanada oshirishga ilhom beradi."}
                    </p>
                    {receiptPhoto && (
                      <div
                        style={{
                          marginTop: "18px",
                          padding: "10px",
                          borderRadius: "16px",
                          border: "1px dashed var(--gs-border-strong)",
                          background: "var(--gs-surface-subtle)",
                          display: "inline-block",
                        }}
                      >
                        <span
                          style={{
                            fontSize: "11.5px",
                            fontWeight: 700,
                            color: "var(--gs-accent)",
                            display: "block",
                            marginBottom: "6px",
                          }}
                        >
                          {isRu
                            ? "Чек загружен"
                            : isEn
                            ? "Receipt uploaded"
                            : "Chek muvaffaqiyatli yuklandi"}
                        </span>
                        <img
                          src={receiptPhoto}
                          alt="Receipt Preview"
                          style={{
                            maxHeight: "130px",
                            maxWidth: "100%",
                            borderRadius: "10px",
                            objectFit: "contain",
                            border: "1px solid var(--gs-border)",
                          }}
                        />
                      </div>
                    )}
                    <div style={{ marginTop: "22px" }}>
                      <button type="button" className="gsPrimaryBtn" onClick={onClose}>
                        {t("close")}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div style={{ textAlign: "center", padding: "4px 8px" }}>
                      <span className="gsEyebrow" style={{ marginBottom: "6px" }}>
                        {isRu ? "ДОБРОВОЛЬНЫЙ ВКЛАД" : isEn ? "COMMUNITY SUPPORT" : "IXTIYORIY KO‘MAK"}
                      </span>
                      <h3 style={{ fontSize: "19px", fontWeight: 850, margin: "0 0 6px", color: "var(--gs-text)" }}>
                        {isRu
                          ? "Поддержка команды GULI"
                          : isEn
                          ? "Support the GULI Team"
                          : "Admin va jamoani qo‘llab-quvvatlash"}
                      </h3>
                      <p className="gsIntroText" style={{ maxWidth: "48ch", margin: "0 auto" }}>
                        {isRu
                          ? "Если вам нравится сервис GULI Market, вы можете поддержать развитие платформы и команды."
                          : isEn
                          ? "If you enjoy shopping with GULI Market, you can support the team maintaining the storefront."
                          : "Agar GULI Market xizmati sizga manzur bo‘lgan bo‘lsa, platforma rivoji va jamoani qo‘llab-quvvatlashingiz mumkin."}
                      </p>
                    </div>

                    {/* 3D Bank Card */}
                    <div
                      className="supportCardBox3D"
                      onMouseMove={handleMouseMove}
                      onMouseLeave={handleMouseLeave}
                      style={{
                        background: "linear-gradient(135deg, #09090b 0%, #1c1124 48%, #25091a 100%)",
                        border: "1px solid rgba(255,255,255,0.14)",
                        borderRadius: "22px",
                        padding: "22px",
                        boxShadow: "0 18px 38px rgba(0, 0, 0, 0.36)",
                        position: "relative",
                        overflow: "hidden",
                        transform: `perspective(1000px) rotateX(${cardRotate.x}deg) rotateY(${cardRotate.y}deg)`,
                        transition: "transform 0.12s cubic-bezier(0.25, 1, 0.5, 1)",
                        color: "#ffffff",
                        userSelect: "none",
                      }}
                    >
                      <div
                        style={{
                          position: "absolute",
                          inset: 0,
                          background: `radial-gradient(circle at ${shinePos.x}% ${shinePos.y}%, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.02) 55%, transparent 100%)`,
                          pointerEvents: "none",
                        }}
                      />
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "flex-start",
                          marginBottom: "22px",
                          position: "relative",
                          zIndex: 2,
                        }}
                      >
                        <div>
                          <span
                            style={{
                              fontSize: "10.5px",
                              fontWeight: 800,
                              color: "#fbbf24",
                              letterSpacing: "0.14em",
                            }}
                          >
                            GULI SUPPORT CARD
                          </span>
                          <div style={{ fontSize: "11px", color: "rgba(255,255,255,0.65)", marginTop: "3px" }}>
                            Uzcard / Humo
                          </div>
                        </div>
                        <div
                          style={{
                            width: "38px",
                            height: "28px",
                            borderRadius: "7px",
                            background: "linear-gradient(135deg, #fef08a 0%, #eab308 55%, #b45309 100%)",
                            border: "1px solid rgba(255,255,255,0.22)",
                          }}
                        />
                      </div>

                      <div style={{ marginBottom: "18px", position: "relative", zIndex: 2 }}>
                        <span
                          style={{
                            fontSize: "10px",
                            color: "rgba(255,255,255,0.55)",
                            display: "block",
                            marginBottom: "5px",
                            textTransform: "uppercase",
                            letterSpacing: "0.1em",
                          }}
                        >
                          {isRu ? "Номер карты" : isEn ? "Card Number" : "Karta raqami"}
                        </span>
                        <b
                          id="support-card-number"
                          style={{
                            fontSize: "20px",
                            letterSpacing: "0.12em",
                            color: "#ffffff",
                            fontVariantNumeric: "tabular-nums",
                            display: "block",
                          }}
                        >
                          {supportCardNumber}
                        </b>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "flex-end",
                          gap: "12px",
                          position: "relative",
                          zIndex: 2,
                        }}
                      >
                        <div>
                          <span
                            style={{
                              fontSize: "9.5px",
                              color: "rgba(255,255,255,0.55)",
                              display: "block",
                              textTransform: "uppercase",
                              letterSpacing: "0.08em",
                              marginBottom: "2px",
                            }}
                          >
                            {isRu ? "Держатель" : isEn ? "Card Holder" : "Karta egasi"}
                          </span>
                          <strong style={{ fontSize: "14px", color: "#f8fafc", fontWeight: 700 }}>
                            {supportCardHolder}
                          </strong>
                        </div>

                        <button
                          type="button"
                          onClick={async () => {
                            await copyToClipboard(supportCardNumber.replace(/\s+/g, ""));
                            setCardCopied(true);
                            onShowToast(
                              isRu
                                ? "✓ Номер карты скопирован"
                                : isEn
                                ? "✓ Card number copied"
                                : "✓ Karta raqami nusxalandi"
                            );
                            triggerHaptic();
                            playTapSound();
                            setTimeout(() => setCardCopied(false), 2000);
                          }}
                          style={{
                            minHeight: "40px",
                            padding: "8px 16px",
                            borderRadius: "12px",
                            border: 0,
                            background: "linear-gradient(135deg, #fbbf24, #d97706)",
                            color: "#18181b",
                            fontSize: "12.5px",
                            fontWeight: 800,
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "6px",
                          }}
                        >
                          {cardCopied ? <Check size={15} strokeWidth={2.5} /> : <Copy size={15} strokeWidth={2.2} />}
                          <span>
                            {cardCopied
                              ? isRu
                                ? "Скопировано"
                                : isEn
                                ? "Copied"
                                : "Nusxalandi"
                              : isRu
                              ? "Копировать"
                              : isEn
                              ? "Copy"
                              : "Nusxalash"}
                          </span>
                        </button>
                      </div>
                    </div>

                    {uploadError && (
                      <div className="gsAlertBox" role="alert">
                        <AlertCircle size={16} strokeWidth={2.2} />
                        <span>{uploadError}</span>
                      </div>
                    )}

                    {supportStep === "details" ? (
                      <button
                        type="button"
                        className="gsPrimaryBtn"
                        onClick={() => {
                          setSupportStep("upload");
                          triggerHaptic();
                          playTapSound();
                        }}
                      >
                        <Upload size={17} strokeWidth={2.2} />
                        <span>
                          {isRu
                            ? "Загрузить чек перевода"
                            : isEn
                            ? "Upload Transfer Receipt"
                            : "Chek rasmini yuklash"}
                        </span>
                      </button>
                    ) : (
                      <div className="gsGroupCard is-padded">
                        <label
                          htmlFor="receipt-upload"
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            justifyContent: "center",
                            padding: "28px 18px",
                            border: "1.5px dashed var(--gs-border-strong)",
                            borderRadius: "16px",
                            background: "var(--gs-surface-subtle)",
                            cursor: isUploading ? "wait" : "pointer",
                            textAlign: "center",
                            gap: "8px",
                          }}
                        >
                          <span className="gsSectionIcon" style={{ width: "48px", height: "48px" }}>
                            <Upload size={22} strokeWidth={2.1} />
                          </span>
                          <strong style={{ fontSize: "14px", color: "var(--gs-text)" }}>
                            {isRu
                              ? "Выбрать фото чека"
                              : isEn
                              ? "Select receipt photo"
                              : "Chek rasmini tanlash"}
                          </strong>
                          <span style={{ fontSize: "12px", color: "var(--gs-text-muted)" }}>
                            {isRu
                              ? "PNG, JPG или WebP до 5 МБ"
                              : isEn
                              ? "PNG, JPG or WebP up to 5 MB"
                              : "PNG, JPG yoki WebP (5 MB gacha)"}
                          </span>
                        </label>
                        <input
                          id="receipt-upload"
                          type="file"
                          accept="image/*"
                          style={{ display: "none" }}
                          onChange={handleReceiptChange}
                          disabled={isUploading}
                        />
                        {isUploading && (
                          <p
                            style={{
                              margin: "12px 0 0",
                              textAlign: "center",
                              fontSize: "12.5px",
                              fontWeight: 700,
                              color: "var(--gs-accent)",
                            }}
                          >
                            {t("receipt_uploading")}
                          </p>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </>
        ) : (
          <>
            <header className="gsModalHeader">
              <div className="gsHeaderInner">
                <div className="gsHeaderTitles">
                  <span className="gsEyebrow">GULI MARKET · 24/7</span>
                  <h2 id="help-modal-title">{t("help_support")}</h2>
                </div>
                <button
                  type="button"
                  className="gsIconBtn"
                  onClick={onClose}
                  aria-label={t("close")}
                  id="help-close-btn"
                >
                  <X size={18} strokeWidth={2.2} />
                </button>
              </div>
            </header>

            <div className="gsModalBody">
              <div className="gsBodyInner">
                {/* Quick Support Channels */}
                <div className="gsFeatureGrid is-two-col">
                  {/* Live Chat Card */}
                  <div className="gsInfoCard">
                    <div className="gsInfoCardTop">
                      <span className="gsInfoCardIcon">
                        <MessageCircle size={20} strokeWidth={2.1} />
                      </span>
                      <div>
                        <span className="gsInfoCardEyebrow">{t("online_status")}</span>
                        <h3 className="gsInfoCardTitle">{t("online_chat")}</h3>
                        <p className="gsInfoCardText">
                          {isRu
                            ? "Текст, фото, видео, голосовые сообщения и файлы в реальном времени."
                            : isEn
                            ? "Real-time text, photo, video, voice notes, and document sharing."
                            : "Matn, rasm, video, ovozli xabar va fayllar orqali tezkor yordam."}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="gsPrimaryBtn"
                      style={{ marginTop: "auto" }}
                      onClick={() => {
                        onClose();
                        onOpenChat();
                      }}
                      id="open-online-chat-btn"
                    >
                      <MessageCircle size={16} strokeWidth={2.2} />
                      <span>{t("chat_with_admin")}</span>
                      <ArrowRight size={15} strokeWidth={2.2} />
                    </button>
                  </div>

                  {/* Call Center Card */}
                  <div className="gsInfoCard">
                    <div className="gsInfoCardTop">
                      <span className="gsInfoCardIcon">
                        <PhoneCall size={20} strokeWidth={2.1} />
                      </span>
                      <div>
                        <span className="gsInfoCardEyebrow">24/7 CALL CENTER</span>
                        <h3 className="gsInfoCardTitle" style={{ fontVariantNumeric: "tabular-nums" }}>
                          {CALL_CENTER_FORMATTED}
                        </h3>
                        <p className="gsInfoCardText">{t("call_center_desc")}</p>
                      </div>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", marginTop: "auto" }}>
                      <a
                        href={`tel:${CALL_CENTER_RAW}`}
                        className="gsPrimaryBtn"
                        style={{ minHeight: "44px", fontSize: "12.5px", padding: "10px 12px" }}
                        id="call-center-direct-btn"
                      >
                        <Phone size={14} strokeWidth={2.2} />
                        <span>{t("call_now")}</span>
                      </a>
                      <button
                        type="button"
                        className="gsSecondaryBtn"
                        style={{ minHeight: "44px", fontSize: "12.5px", padding: "10px 12px" }}
                        onClick={handleCopyNumber}
                        id="copy-phone-btn"
                        title={t("copy_number")}
                      >
                        {phoneCopied ? (
                          <Check size={14} strokeWidth={2.4} color="var(--gs-success)" />
                        ) : (
                          <Copy size={14} strokeWidth={2.2} />
                        )}
                        <span>
                          {phoneCopied
                            ? isRu
                              ? "Готово"
                              : isEn
                              ? "Copied"
                              : "Nusxalandi"
                            : isRu
                            ? "Копировать"
                            : isEn
                            ? "Copy"
                            : "Nusxa"}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Support Project Card */}
                <div className="gsInfoCard">
                  <div className="gsInfoCardTop">
                    <span className="gsInfoCardIcon">
                      <HeartHandshake size={20} strokeWidth={2.1} />
                    </span>
                    <div style={{ flex: 1 }}>
                      <span className="gsInfoCardEyebrow">
                        {isRu ? "ПОДДЕРЖКА СЕРВИСА" : isEn ? "PROJECT SUPPORT" : "LOYIHA KO‘MAGI"}
                      </span>
                      <h3 className="gsInfoCardTitle">
                        {isRu
                          ? "Поддержать команду GULI"
                          : isEn
                          ? "Support the GULI Team"
                          : "Admin va loyihani qo‘llab-quvvatlash"}
                      </h3>
                      <p className="gsInfoCardText">
                        {isRu
                          ? "Добровольный вклад в развитие платформы и улучшение качества сервиса."
                          : isEn
                          ? "Optional contribution to help us develop new features and faster service."
                          : "Platforma rivoji va xizmat sifatini yanada yaxshilash uchun ixtiyoriy hissa."}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="gsSecondaryBtn"
                    style={{ width: "100%", justifyContent: "space-between" }}
                    onClick={() => {
                      setSupportStep("details");
                      triggerHaptic();
                      playTapSound();
                    }}
                    id="open-support-btn"
                  >
                    <span>
                      {isRu
                        ? "Перейти к реквизитам поддержки"
                        : isEn
                        ? "View support details"
                        : "Qo‘llab-quvvatlash tafsilotlari"}
                    </span>
                    <ArrowRight size={16} strokeWidth={2.2} />
                  </button>
                </div>

                {/* FAQ Accordion */}
                <section className="gsSection">
                  <div className="gsSectionHeader">
                    <div>
                      <span className="gsEyebrow">FAQ</span>
                      <h3 className="gsSectionTitle" style={{ fontSize: "16px", marginTop: "2px" }}>
                        {t("quick_questions")}
                      </h3>
                    </div>
                  </div>

                  <div className="gsFaqList">
                    {faqs.map((faq, index) => {
                      const isOpen = openFaq === index;
                      return (
                        <div
                          key={index}
                          className={`gsFaqItem ${isOpen ? "is-open" : ""}`}
                          id={`faq-item-${index}`}
                        >
                          <button
                            type="button"
                            className="gsFaqBtn"
                            aria-expanded={isOpen}
                            onClick={() => setOpenFaq(isOpen ? null : index)}
                          >
                            <span>{faq.q}</span>
                            <ChevronDown
                              size={17}
                              strokeWidth={2.2}
                              style={{
                                flexShrink: 0,
                                transform: isOpen ? "rotate(180deg)" : "rotate(0deg)",
                                transition: "transform 0.18s ease",
                                color: "var(--gs-text-muted)",
                              }}
                            />
                          </button>
                          {isOpen && <div className="gsFaqAnswer">{faq.a}</div>}
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>
            </div>

            <footer className="gsModalFooter">
              <div className="gsFooterInner">
                <button type="button" className="gsPrimaryBtn" onClick={onClose} id="help-ok-btn">
                  {t("close")}
                </button>
              </div>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}
