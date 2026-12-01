import React, { useState, useEffect } from "react";
import { ArrowUpRight, X } from "lucide-react";
import { getSocialLinks, SocialLinks } from "../utils/socialLinks";
import { type Language, getTranslation } from "../utils/translations";
import { extractSocialHandle, toSafeExternalHref } from "../utils/settingsLogic";
import "./SettingsPages.css";

interface SocialLinksModalProps {
  isOpen: boolean;
  onClose: () => void;
  language?: Language;
}

export const SocialLinksModal: React.FC<SocialLinksModalProps> = ({
  isOpen,
  onClose,
  language = "uz",
}) => {
  const [links, setLinks] = useState<SocialLinks>(getSocialLinks());

  useEffect(() => {
    const handleUpdate = () => {
      setLinks(getSocialLinks());
    };
    window.addEventListener("guli_social_links_updated", handleUpdate);
    window.addEventListener("storage", handleUpdate);
    return () => {
      window.removeEventListener("guli_social_links_updated", handleUpdate);
      window.removeEventListener("storage", handleUpdate);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isRu = language === "ru";
  const isEn = language === "en";

  const igHref = toSafeExternalHref(links.instagram);
  const tgHref = toSafeExternalHref(links.telegram);
  const ttHref = toSafeExternalHref(links.tiktok);

  const igHandle = extractSocialHandle(links.instagram, "@guli_3550_");
  const tgHandle = extractSocialHandle(links.telegram, "@pijama3550");
  const ttHandle = extractSocialHandle(links.tiktok, "@guli_3550");

  return (
    <div
      className="gsModalOverlay"
      onMouseDown={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="social-links-modal-title"
    >
      <div
        className="gsModalCard"
        style={{ maxWidth: "460px" }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header className="gsModalHeader">
          <div className="gsHeaderTitles">
            <span className="gsEyebrow">
              {isRu ? "ОФИЦИАЛЬНЫЕ КАНАЛЫ" : isEn ? "OFFICIAL CHANNELS" : "RASMIY SAHIFALARIMIZ"}
            </span>
            <h2 id="social-links-modal-title">
              {isRu ? "Социальные сети" : isEn ? "Social Networks" : "Ijtimoiy tarmoqlar"}
            </h2>
          </div>
          <button
            type="button"
            className="gsIconBtn"
            onClick={onClose}
            aria-label={getTranslation("close", language)}
          >
            <X size={18} strokeWidth={2.2} />
          </button>
        </header>

        <div className="gsModalBody">
          <div className="gsBodyInner" style={{ gap: "14px" }}>
            <p className="gsIntroText">
              {isRu
                ? "Подписывайтесь на официальные страницы GULI Market, чтобы первыми видеть новые поступления, видеообзоры и акции."
                : isEn
                ? "Follow official GULI Market channels to discover new collections, video previews, and seasonal offers first."
                : "GULI Market rasmiy sahifalariga obuna bo‘ling va yangi kolleksiyalar, video sharhlar hamda maxsus takliflardan birinchi bo‘lib xabardor bo‘ling."}
            </p>

            <div style={{ display: "grid", gap: "10px" }}>
              {/* Instagram */}
              <a
                href={igHref}
                target="_blank"
                rel="noopener noreferrer"
                className="gsSocialCard"
              >
                <div style={{ flexShrink: 0, display: "grid", placeItems: "center" }}>
                  <svg width="38" height="38" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <rect x="2" y="2" width="20" height="20" rx="6" fill="url(#ig-modal-grad)" />
                    <path
                      fillRule="evenodd"
                      clipRule="evenodd"
                      d="M12 7C9.23858 7 7 9.23858 7 12C7 14.7614 9.23858 17 12 17C14.7614 17 17 14.7614 17 12C17 9.23858 14.7614 7 12 7ZM9 12C9 10.3431 10.3431 9 12 9C13.6569 9 15 10.3431 15 12C15 13.6569 13.6569 15 12 15C10.3431 15 9 13.6569 9 12Z"
                      fill="white"
                    />
                    <circle cx="17.2" cy="6.8" r="1.3" fill="white" />
                    <defs>
                      <linearGradient id="ig-modal-grad" x1="2" y1="22" x2="22" y2="2" gradientUnits="userSpaceOnUse">
                        <stop stopColor="#f09433" />
                        <stop offset="0.25" stopColor="#e6683c" />
                        <stop offset="0.5" stopColor="#dc2743" />
                        <stop offset="0.75" stopColor="#cc2366" />
                        <stop offset="1" stopColor="#bc1888" />
                      </linearGradient>
                    </defs>
                  </svg>
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="gsSocialMetaRow">
                    <b className="gsRowTitle" style={{ fontSize: "15px" }}>Instagram</b>
                    <span className="gsSocialHandle">
                      <span>{igHandle}</span>
                      <ArrowUpRight size={14} strokeWidth={2.3} />
                    </span>
                  </div>
                  <small className="gsRowDesc">
                    {isRu
                      ? "Фото и видеообзоры новых моделей"
                      : isEn
                      ? "Photo & video lookbooks of new arrivals"
                      : "Yangi to‘plamlar foto va video ko‘rinishlari"}
                  </small>
                </div>
              </a>

              {/* Telegram */}
              <a
                href={tgHref}
                target="_blank"
                rel="noopener noreferrer"
                className="gsSocialCard"
              >
                <div style={{ flexShrink: 0, display: "grid", placeItems: "center" }}>
                  <svg width="38" height="38" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <circle cx="12" cy="12" r="11" fill="#2AABEE" />
                    <path
                      d="M5.5 11.8L16.8 7.2C17.3 7 17.8 7.3 17.6 7.9L15.7 16.8C15.6 17.3 15.1 17.5 14.6 17.2L11.5 14.9L10 16.3C9.8 16.5 9.6 16.6 9.4 16.6L9.6 13.8L14.7 9.2C14.9 9 14.6 8.8 14.4 8.9L8.1 12.9L5.4 12C4.9 11.9 4.9 11.3 5.5 11.8Z"
                      fill="white"
                    />
                  </svg>
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="gsSocialMetaRow">
                    <b className="gsRowTitle" style={{ fontSize: "15px" }}>Telegram</b>
                    <span className="gsSocialHandle" style={{ color: "#2AABEE" }}>
                      <span>{tgHandle}</span>
                      <ArrowUpRight size={14} strokeWidth={2.3} />
                    </span>
                  </div>
                  <small className="gsRowDesc">
                    {isRu
                      ? "Официальный канал с новинками и ценами"
                      : isEn
                      ? "Official channel with prices & restocks"
                      : "Rasmiy kanal, yangi kelgan modellar va narxlar"}
                  </small>
                </div>
              </a>

              {/* TikTok */}
              <a
                href={ttHref}
                target="_blank"
                rel="noopener noreferrer"
                className="gsSocialCard"
              >
                <div style={{ flexShrink: 0, display: "grid", placeItems: "center" }}>
                  <svg width="38" height="38" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <rect width="24" height="24" rx="7" fill="#111111" />
                    <path
                      d="M16.6 8.2C15.5 8.2 14.5 7.7 13.8 6.9V14.1C13.8 16.8 11.6 19 8.9 19C6.2 19 4 16.8 4 14.1C4 11.4 6.2 9.2 8.9 9.2C9.2 9.2 9.6 9.2 9.9 9.3V11.5C9.6 11.4 9.2 11.4 8.9 11.4C7.4 11.4 6.2 12.6 6.2 14.1C6.2 15.6 7.4 16.8 8.9 16.8C10.4 16.8 11.6 15.6 11.6 14.1V4H13.8C13.8 5.4 14.9 6.5 16.3 6.6V8.2H16.6Z"
                      fill="#25F4EE"
                    />
                    <path
                      d="M16.3 7.8C15.3 7.8 14.3 7.3 13.6 6.5V13.7C13.6 16.4 11.4 18.6 8.7 18.6C6 18.6 3.8 16.4 3.8 13.7C3.8 11 6 8.8 8.7 8.8C9 8.8 9.4 8.8 9.7 8.9V11.1C9.4 11 9 11 8.7 11C7.2 11 6 12.2 6 13.7C6 15.2 7.2 16.4 8.7 16.4C10.2 16.4 11.4 15.2 11.4 13.7V3.6H13.6C13.6 5 14.7 6.1 16.1 6.2V7.8H16.3Z"
                      fill="#FE2C55"
                    />
                    <path
                      d="M16.5 8C15.4 8 14.4 7.5 13.7 6.7V13.9C13.7 16.6 11.5 18.8 8.8 18.8C6.1 18.8 3.9 16.6 3.9 13.9C3.9 11.2 6.1 9 8.8 9C9.1 9 9.5 9 9.8 9.1V11.3C9.5 11.2 9.1 11.2 8.8 11.2C7.3 11.2 6.1 12.4 6.1 13.9C6.1 15.4 7.3 16.6 8.8 16.6C10.3 16.6 11.5 15.4 11.5 13.9V3.8H13.7C13.7 5.2 14.8 6.3 16.2 6.4V8H16.5Z"
                      fill="white"
                    />
                  </svg>
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="gsSocialMetaRow">
                    <b className="gsRowTitle" style={{ fontSize: "15px" }}>TikTok</b>
                    <span className="gsSocialHandle" style={{ color: "var(--gs-text)" }}>
                      <span>{ttHandle}</span>
                      <ArrowUpRight size={14} strokeWidth={2.3} />
                    </span>
                  </div>
                  <small className="gsRowDesc">
                    {isRu
                      ? "Короткие видеопримерки и обзоры"
                      : isEn
                      ? "Short video previews and styling tips"
                      : "Qisqa video sharhlar va kolleksiya ko‘rinishlari"}
                  </small>
                </div>
              </a>
            </div>
          </div>
        </div>

        <footer className="gsModalFooter">
          <div className="gsFooterInner">
            <button type="button" className="gsPrimaryBtn" onClick={onClose}>
              {getTranslation("close", language)}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
};
