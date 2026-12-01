import { useState, useEffect } from "react";
import {
  Bell,
  Check,
  Coins,
  Database,
  Globe,
  Moon,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import { type Language, getTranslation, TranslationKey } from "../utils/translations";
import { type Currency } from "../utils/currency";
import { playTapSound, triggerHaptic } from "../utils/soundEffects";
import { measureStorageUsage } from "../utils/settingsLogic";
import "./SettingsPages.css";

type SettingsModalProps = {
  theme: "light" | "dark";
  onThemeChange: (theme: "light" | "dark") => void;
  language: Language;
  onLanguageChange: (lang: Language) => void;
  currency: Currency;
  onCurrencyChange: (curr: Currency) => void;
  hapticsEnabled: boolean;
  onHapticsToggle: (enabled: boolean) => void;
  density: "normal" | "compact" | "large";
  onDensityChange: (density: "normal" | "compact" | "large") => void;
  orderAlerts: boolean;
  onOrderAlertsToggle: (enabled: boolean) => void;
  promoAlerts: boolean;
  onPromoAlertsToggle: (enabled: boolean) => void;
  onClose: () => void;
  onClearCache: () => void;
  onResetSettings: () => void;
};

export function SettingsModal({
  theme,
  onThemeChange,
  language,
  onLanguageChange,
  currency,
  onCurrencyChange,
  hapticsEnabled,
  onHapticsToggle,
  density,
  onDensityChange,
  orderAlerts,
  onOrderAlertsToggle,
  promoAlerts,
  onPromoAlertsToggle,
  onClose,
  onClearCache,
  onResetSettings,
}: SettingsModalProps) {
  const t = (key: TranslationKey) => getTranslation(key, language);
  const isRu = language === "ru";
  const isEn = language === "en";

  const [storageStats, setStorageStats] = useState(() => {
    try {
      return measureStorageUsage(localStorage);
    } catch {
      return measureStorageUsage(null);
    }
  });
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const handleSoundHapticClick = () => {
    playTapSound(hapticsEnabled);
    triggerHaptic(hapticsEnabled, "light");
  };

  const refreshStorageStats = () => {
    try {
      setStorageStats(measureStorageUsage(localStorage));
    } catch {}
  };

  const currencyMeta: Record<Currency, string> = {
    UZS: isRu ? "Основная (сум)" : isEn ? "Base (so‘m)" : "Asosiy (so‘m)",
    USD: "1 $ ≈ 12 800",
    RUB: "1 ₽ ≈ 140",
  };

  return (
    <div
      className="gsModalOverlay"
      onMouseDown={onClose}
      id="settings-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div
        className="gsModalCard"
        onMouseDown={(e) => e.stopPropagation()}
        id="settings-modal-card"
      >
        <header className="gsModalHeader">
          <div className="gsHeaderTitles">
            <span className="gsEyebrow">{t("settings")}</span>
            <h2 id="settings-modal-title">{t("settings_title")}</h2>
          </div>
          <button
            type="button"
            className="gsIconBtn"
            onClick={() => {
              handleSoundHapticClick();
              onClose();
            }}
            aria-label={t("close")}
            id="settings-close-btn"
          >
            <X size={18} strokeWidth={2.2} />
          </button>
        </header>

        <div className="gsModalBody">
          <div className="gsBodyInner">
            {/* 1. Theme */}
            <section className="gsSection">
              <div className="gsSectionHeader">
                <span className="gsSectionIcon">
                  {theme === "dark" ? <Moon size={17} /> : <Sun size={17} />}
                </span>
                <div>
                  <h3 className="gsSectionTitle">{t("theme_setting")}</h3>
                  <small className="gsSectionSub">{t("theme_desc")}</small>
                </div>
              </div>

              <div className="gsSegmentGrid2">
                <button
                  type="button"
                  className={`gsChoiceTile ${theme === "light" ? "is-active" : ""}`}
                  onClick={() => {
                    onThemeChange("light");
                    handleSoundHapticClick();
                  }}
                  id="theme-btn-light"
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
                    <Sun size={16} strokeWidth={2.2} />
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {t("theme_light")}
                    </span>
                  </span>
                  {theme === "light" && <Check size={16} strokeWidth={2.5} />}
                </button>

                <button
                  type="button"
                  className={`gsChoiceTile ${theme === "dark" ? "is-active" : ""}`}
                  onClick={() => {
                    onThemeChange("dark");
                    handleSoundHapticClick();
                  }}
                  id="theme-btn-dark"
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
                    <Moon size={16} strokeWidth={2.2} />
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {t("theme_dark")}
                    </span>
                  </span>
                  {theme === "dark" && <Check size={16} strokeWidth={2.5} />}
                </button>
              </div>
            </section>

            {/* 2. Language */}
            <section className="gsSection">
              <div className="gsSectionHeader">
                <span className="gsSectionIcon">
                  <Globe size={17} />
                </span>
                <div>
                  <h3 className="gsSectionTitle">{t("lang_setting")}</h3>
                  <small className="gsSectionSub">{t("lang_desc")}</small>
                </div>
              </div>

              <div className="gsGroupCard">
                <button
                  type="button"
                  className={`gsRowItem ${language === "uz" ? "is-active" : ""}`}
                  onClick={() => {
                    onLanguageChange("uz");
                    handleSoundHapticClick();
                  }}
                  id="lang-btn-uz"
                >
                  <span className="gsRowLead">
                    <span className="gsLangCodeChip">UZ</span>
                    <span className="gsRowText">
                      <b className="gsRowTitle">{t("lang_uz")}</b>
                      <small className="gsRowDesc">O‘zbek tili (Lotin)</small>
                    </span>
                  </span>
                  {language === "uz" && <Check size={17} strokeWidth={2.5} color="var(--gs-accent)" />}
                </button>

                <button
                  type="button"
                  className={`gsRowItem ${language === "ru" ? "is-active" : ""}`}
                  onClick={() => {
                    onLanguageChange("ru");
                    handleSoundHapticClick();
                  }}
                  id="lang-btn-ru"
                >
                  <span className="gsRowLead">
                    <span className="gsLangCodeChip">RU</span>
                    <span className="gsRowText">
                      <b className="gsRowTitle">{t("lang_ru")}</b>
                      <small className="gsRowDesc">Русский язык</small>
                    </span>
                  </span>
                  {language === "ru" && <Check size={17} strokeWidth={2.5} color="var(--gs-accent)" />}
                </button>

                <button
                  type="button"
                  className={`gsRowItem ${language === "en" ? "is-active" : ""}`}
                  onClick={() => {
                    onLanguageChange("en");
                    handleSoundHapticClick();
                  }}
                  id="lang-btn-en"
                >
                  <span className="gsRowLead">
                    <span className="gsLangCodeChip">EN</span>
                    <span className="gsRowText">
                      <b className="gsRowTitle">{t("lang_en")}</b>
                      <small className="gsRowDesc">English (International)</small>
                    </span>
                  </span>
                  {language === "en" && <Check size={17} strokeWidth={2.5} color="var(--gs-accent)" />}
                </button>
              </div>
            </section>

            {/* 3. Display Currency */}
            <section className="gsSection">
              <div className="gsSectionHeader">
                <span className="gsSectionIcon">
                  <Coins size={17} />
                </span>
                <div>
                  <h3 className="gsSectionTitle">{t("currency_setting")}</h3>
                  <small className="gsSectionSub">{t("currency_desc")}</small>
                </div>
              </div>

              <div className="gsSegmentGrid3">
                {(["UZS", "USD", "RUB"] as Currency[]).map((curr) => (
                  <button
                    key={curr}
                    type="button"
                    className={`gsChoiceTile is-stacked ${currency === curr ? "is-active" : ""}`}
                    onClick={() => {
                      onCurrencyChange(curr);
                      handleSoundHapticClick();
                    }}
                  >
                    <span>{curr}</span>
                    <span className="gsChoiceMeta">{currencyMeta[curr]}</span>
                  </button>
                ))}
              </div>
            </section>

            {/* 4. Font Scale & Layout Density */}
            <section className="gsSection">
              <div className="gsSectionHeader">
                <span className="gsSectionIcon">
                  <SlidersHorizontal size={17} />
                </span>
                <div>
                  <h3 className="gsSectionTitle">{t("density_setting")}</h3>
                  <small className="gsSectionSub">{t("density_desc")}</small>
                </div>
              </div>

              <div className="gsSegmentGrid3">
                {(
                  [
                    { key: "compact", label: t("density_compact") },
                    { key: "normal", label: t("density_normal") },
                    { key: "large", label: t("density_large") },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className={`gsChoiceTile is-stacked ${density === item.key ? "is-active" : ""}`}
                    onClick={() => {
                      onDensityChange(item.key);
                      handleSoundHapticClick();
                    }}
                  >
                    <span style={{ fontSize: "12.5px" }}>{item.label}</span>
                  </button>
                ))}
              </div>
            </section>

            {/* 5. Interaction & Notifications */}
            <section className="gsSection">
              <div className="gsSectionHeader">
                <span className="gsSectionIcon">
                  <Bell size={17} />
                </span>
                <div>
                  <h3 className="gsSectionTitle">{t("notif_prefs")}</h3>
                  <small className="gsSectionSub">{t("notif_prefs_desc")}</small>
                </div>
              </div>

              <div className="gsGroupCard">
                <div className="gsRowItem">
                  <div className="gsRowLead">
                    <span className="gsSectionIcon" style={{ width: "32px", height: "32px", minWidth: "32px" }}>
                      <Volume2 size={15} />
                    </span>
                    <div className="gsRowText">
                      <b className="gsRowTitle">{t("haptics_setting")}</b>
                      <small className="gsRowDesc">{t("haptics_desc")}</small>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={hapticsEnabled}
                    aria-label={t("haptics_setting")}
                    className={`gsSwitch ${hapticsEnabled ? "is-on" : ""}`}
                    onClick={() => {
                      const next = !hapticsEnabled;
                      onHapticsToggle(next);
                      playTapSound(next);
                      triggerHaptic(next, "medium");
                    }}
                  >
                    <span className="gsSwitchThumb" />
                  </button>
                </div>

                <div className="gsRowItem">
                  <div className="gsRowText">
                    <b className="gsRowTitle">{t("order_alerts")}</b>
                    <small className="gsRowDesc">
                      {isRu
                        ? "Проверка чека, сборка и доставка заказа"
                        : isEn
                        ? "Receipt approval, assembly and shipping updates"
                        : "Chek tasdiqlanishi, yig‘ish va yetkazish xabarlari"}
                    </small>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={orderAlerts}
                    aria-label={t("order_alerts")}
                    className={`gsSwitch ${orderAlerts ? "is-on" : ""}`}
                    onClick={() => {
                      onOrderAlertsToggle(!orderAlerts);
                      handleSoundHapticClick();
                    }}
                  >
                    <span className="gsSwitchThumb" />
                  </button>
                </div>

                <div className="gsRowItem">
                  <div className="gsRowText">
                    <b className="gsRowTitle">{t("promo_alerts")}</b>
                    <small className="gsRowDesc">
                      {isRu
                        ? "Новые коллекции и персональные промокоды"
                        : isEn
                        ? "New arrivals and seasonal promo offers"
                        : "Yangi to‘plamlar va shaxsiy promokod takliflari"}
                    </small>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={promoAlerts}
                    aria-label={t("promo_alerts")}
                    className={`gsSwitch ${promoAlerts ? "is-on" : ""}`}
                    onClick={() => {
                      onPromoAlertsToggle(!promoAlerts);
                      handleSoundHapticClick();
                    }}
                  >
                    <span className="gsSwitchThumb" />
                  </button>
                </div>
              </div>
            </section>

            {/* 6. Storage & Safe Cache */}
            <section className="gsSection">
              <div className="gsSectionHeader">
                <span className="gsSectionIcon">
                  <Database size={17} />
                </span>
                <div>
                  <h3 className="gsSectionTitle">{t("storage_privacy")}</h3>
                  <small className="gsSectionSub">
                    {isRu
                      ? "Аккаунт, корзина и адреса сохраняются при очистке кэша"
                      : isEn
                      ? "Account, cart and saved addresses stay intact when clearing cache"
                      : "Kesh tozalanganda hisob, savat va manzillar saqlanib qoladi"}
                  </small>
                </div>
              </div>

              <div className="gsGroupCard is-padded" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "13px" }}>
                  <span style={{ color: "var(--gs-text-muted)" }}>{t("storage_used")}</span>
                  <b style={{ color: "var(--gs-text)", fontVariantNumeric: "tabular-nums" }}>
                    {storageStats.cacheLabel}
                  </b>
                </div>

                {actionFeedback && (
                  <div className="gsNoticeSuccess" role="status">
                    {actionFeedback}
                  </div>
                )}

                <div className="gsSegmentGrid2">
                  <button
                    type="button"
                    className="gsDangerBtn"
                    onClick={() => {
                      onClearCache();
                      handleSoundHapticClick();
                      refreshStorageStats();
                      setActionFeedback(t("cache_cleared"));
                    }}
                    id="clear-cache-btn"
                  >
                    <Trash2 size={15} strokeWidth={2.2} />
                    <span>{t("clear_cache")}</span>
                  </button>

                  <button
                    type="button"
                    className="gsSecondaryBtn"
                    onClick={() => {
                      onResetSettings();
                      handleSoundHapticClick();
                      refreshStorageStats();
                      setActionFeedback(t("reset_settings_confirm"));
                    }}
                  >
                    <RotateCcw size={15} strokeWidth={2.2} />
                    <span>{t("reset_settings")}</span>
                  </button>
                </div>

                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    fontSize: "11.5px",
                    color: "var(--gs-text-muted)",
                    paddingTop: "4px",
                    borderTop: "1px solid var(--gs-divider)",
                  }}
                >
                  <span>{t("app_version")}</span>
                  <strong style={{ color: "var(--gs-text)" }}>GULI Market</strong>
                </div>
              </div>
            </section>
          </div>
        </div>

        <footer className="gsModalFooter">
          <div className="gsFooterInner">
            <button
              type="button"
              className="gsPrimaryBtn"
              onClick={() => {
                handleSoundHapticClick();
                onClose();
              }}
              id="settings-save-btn"
            >
              {t("close")}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
