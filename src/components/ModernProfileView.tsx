import React, { Suspense, lazy, useState, useEffect, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Crown,
  FileText,
  Globe,
  Heart,
  LogOut,
  MapPin,
  MessageCircle,
  Package,
  Pencil,
  Phone,
  PhoneCall,
  Ruler,
  Settings,
  Share2,
  ShoppingBag,
  Sparkles,
  Tag,
  Ticket,
  Trash2,
  Truck,
  User,
  Wallet,
  X,
} from "lucide-react";
import { buildApiUrl } from "../lib/apiOrigin";
import type { Order } from "../App";
import type { Language } from "../utils/translations";
import type { Currency } from "../utils/currency";
import type { AuthUser } from "./CustomerAuthModal";
import {
  calculateOrderSummary,
  countSavedPromos,
  formatUzsPrice,
  isR2AvatarUrl,
  isSafeAvatarUrl,
  splitFullName,
  validateAvatarFile,
  VIP_THRESHOLD_UZS,
} from "../utils/profileMetrics";
import "./ModernProfileCardBg.css";
import "./ModernProfileView.css";
import { GULI_LOGO_BASE64 } from "../utils/guliLogoBase64";
import { SocialPromoSection } from "./socialPromo/SocialPromoSection";

const GuliAiModelViewer = lazy(() => import("./GuliAiModelViewer"));

type PromoModalType = "cashback" | "chat" | "call" | "vip" | null;

export const TelegramLogoIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 240 240"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    style={{ flexShrink: 0, display: "inline-block", verticalAlign: "middle", ...style }}
  >
    <circle cx="120" cy="120" r="120" fill="url(#tg_logo_icon_grad)" />
    <path
      d="M183.9 61.2L35.6 118.4C25.4 122.5 25.5 128.2 33.8 130.8L71.9 142.7L160.1 87C164.3 84.4 168.1 85.9 164.9 88.7L93.5 153.2L90.7 195.4C94.8 195.4 96.6 193.5 98.9 191.3L120.5 170.3L165.4 203.4C173.7 208 179.6 205.6 181.7 195.7L211.1 57.5C214.1 45.4 206.5 40 183.9 61.2Z"
      fill="white"
    />
    <defs>
      <linearGradient id="tg_logo_icon_grad" x1="120" y1="0" x2="120" y2="240" gradientUnits="userSpaceOnUse">
        <stop stopColor="#2AABEE" />
        <stop offset="1" stopColor="#229ED9" />
      </linearGradient>
    </defs>
  </svg>
);

export const CashbackLogoIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    style={{ flexShrink: 0, display: "inline-block", verticalAlign: "middle", ...style }}
  >
    <circle cx="12" cy="12" r="10" fill="url(#cashback_badge_grad)" stroke="#FDE68A" strokeWidth="1.2" />
    <circle cx="12" cy="12" r="8" stroke="rgba(255,255,255,0.45)" strokeWidth="0.8" strokeDasharray="2 1.5" />
    <path
      d="M9 9.5a1.5 1.5 0 1 1 3 0c0 1.5-3 1.8-3 3.5h3.5M12 17v-1M15.5 8.5l-7 7"
      stroke="#FFFFFF"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <defs>
      <linearGradient id="cashback_badge_grad" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
        <stop stopColor="#F59E0B" />
        <stop offset="1" stopColor="#D97706" />
      </linearGradient>
    </defs>
  </svg>
);

export const LiveChatLogoIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    style={{ flexShrink: 0, display: "inline-block", verticalAlign: "middle", ...style }}
  >
    <circle cx="12" cy="12" r="10" fill="url(#livechat_badge_grad)" stroke="#BAE6FD" strokeWidth="1.2" />
    <path
      d="M7.5 14.5L6 17.5l3.2-1c.9.3 1.8.5 2.8.5 4 0 7-2.6 7-6s-3-6-7-6-7 2.6-7 6c0 1.5.6 2.9 1.5 4v0z"
      fill="#FFFFFF"
    />
    <circle cx="9.5" cy="10.5" r="1" fill="#0284C7" />
    <circle cx="12" cy="10.5" r="1" fill="#0284C7" />
    <circle cx="14.5" cy="10.5" r="1" fill="#0284C7" />
    <defs>
      <linearGradient id="livechat_badge_grad" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
        <stop stopColor="#38BDF8" />
        <stop offset="1" stopColor="#0284C7" />
      </linearGradient>
    </defs>
  </svg>
);

export const CallCenterLogoIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    style={{ flexShrink: 0, display: "inline-block", verticalAlign: "middle", ...style }}
  >
    <circle cx="12" cy="12" r="10" fill="url(#callcenter_badge_grad)" stroke="#A7F3D0" strokeWidth="1.2" />
    <path d="M7 13.5v-2a5 5 0 0 1 10 0v2" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
    <rect x="5.5" y="12" width="3" height="4.5" rx="1.5" fill="#FFFFFF" />
    <rect x="15.5" y="12" width="3" height="4.5" rx="1.5" fill="#FFFFFF" />
    <path d="M17 14.5v1.2a2 2 0 0 1-2 2h-2.5" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
    <circle cx="12" cy="17.7" r="1" fill="#FFFFFF" />
    <defs>
      <linearGradient id="callcenter_badge_grad" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
        <stop stopColor="#10B981" />
        <stop offset="1" stopColor="#059669" />
      </linearGradient>
    </defs>
  </svg>
);

export const VipCrownLogoIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    style={{ flexShrink: 0, display: "inline-block", verticalAlign: "middle", ...style }}
  >
    <circle cx="12" cy="12" r="10" fill="url(#vipcrown_badge_grad)" stroke="#E9D5FF" strokeWidth="1.2" />
    <path
      d="M6 16.5h12l-1.5-6.5-3 3.5-1.5-5-1.5 5-3-3.5L6 16.5z"
      fill="#FEF08A"
      stroke="#F59E0B"
      strokeWidth="1.2"
      strokeLinejoin="round"
    />
    <circle cx="12" cy="8" r="0.9" fill="#FFFFFF" />
    <circle cx="7.5" cy="9.5" r="0.8" fill="#FFFFFF" />
    <circle cx="16.5" cy="9.5" r="0.8" fill="#FFFFFF" />
    <rect x="7" y="15" width="10" height="1.2" rx="0.6" fill="#F59E0B" />
    <defs>
      <linearGradient id="vipcrown_badge_grad" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
        <stop stopColor="#A855F7" />
        <stop offset="1" stopColor="#7E22CE" />
      </linearGradient>
    </defs>
  </svg>
);

const getPromoModalData = (lang: Language) => ({
  cashback: {
    bgClass: "guli-promo-bg-cashback",
    badge: lang === "ru" ? "2% Реальный кэшбэк" : lang === "en" ? "2% Real Cashback" : "2% Real Keshbek",
    badgeColor: "#fef08a",
    badgeBg: "rgba(245, 158, 11, 0.35)",
    badgeBorder: "rgba(245, 158, 11, 0.65)",
    glowColor: "rgba(245, 158, 11, 0.45)",
    icon: CashbackLogoIcon,
    title:
      lang === "ru"
        ? "Получайте 2% реального кэшбэка с каждой покупки!"
        : lang === "en"
        ? "Get 2% Real Cashback on Every Purchase!"
        : "Har bir xaridingizdan 2% Naqd Keshbek oling!",
    subtitle:
      lang === "ru"
        ? "2% от суммы каждого заказа автоматически начисляются в ваш личный кошелек GULI."
        : lang === "en"
        ? "2% of every purchase is automatically credited back to your personal secure wallet."
        : "GULI shaxsiy hisobingizga har bir to‘lovingizdan avtomatik 2% qaytadi va shaxsiy hamyoningizda xavfsiz jamg‘ariladi.",
    urgencyText:
      lang === "ru"
        ? "⚡ Каждый 1 сум кэшбэка — это 100% реальные деньги для следующих покупок!"
        : lang === "en"
        ? "⚡ Every 1 UZS cashback is 100% real value for your future orders!"
        : "⚡ Har 1 so‘m keshbek — bu keyingi xaridingiz uchun 100% real pul!",
    benefits: [
      {
        emoji: "💰",
        title: lang === "ru" ? "Мгновенное начисление" : lang === "en" ? "Instant Calculation" : "Darhol va avtomatik hisoblash",
        desc:
          lang === "ru"
            ? "Как только заказ подтверждается, 2% кэшбэк переводится на баланс без задержек."
            : lang === "en"
            ? "As soon as your order is approved, full 2% cashback is credited to your balance."
            : "Buyurtmangiz tasdiqlanishi bilanoq 2% to‘liq keshbek balansingizga o‘tadi.",
      },
      {
        emoji: "💸",
        title: lang === "ru" ? "Тратьте как настоящие деньги" : lang === "en" ? "Spend Like Real Cash" : "100% Haqiqiy puldek sarflang",
        desc:
          lang === "ru"
            ? "Вы можете покрыть сумму следующей покупки накопленным кэшбэком."
            : lang === "en"
            ? "Use your cashback balance to pay toward your next orders."
            : "Keyingi xaridlaringizda buyurtma summasini jamg‘arilgan keshbek bilan qoplashingiz mumkin.",
      },
      {
        emoji: "📊",
        title: lang === "ru" ? "Прозрачный кошелек" : lang === "en" ? "Transparent Wallet" : "Shaffof keshbek hamyoni",
        desc:
          lang === "ru"
            ? "Вся история начислений и списаний всегда доступна в вашем профиле."
            : lang === "en"
            ? "Track all incoming credits, used funds, and total balance directly in your profile."
            : "Profilingizda keshbek tushumlari va mavjud balansning aniq hisob-kitobi doimo ko‘rinib turadi.",
      },
      {
        emoji: "🎁",
        title: lang === "ru" ? "Суммируется со скидками" : lang === "en" ? "Combines with Discounts" : "Chegirmalar ustiga qo‘shiladi",
        desc:
          lang === "ru"
            ? "Кэшбэк начисляется поверх всех сезонных акций, распродаж и промокодов."
            : lang === "en"
            ? "Earn 2% cashback on top of all discounts, secret sales, and promo codes."
            : "Barcha aksiyalar, mavsumiy chegirmalar va promokodlar ustiga qo‘shimcha 2% keshbek hisoblanadi.",
      },
    ],
    ctaText: lang === "ru" ? "Зарегистрироваться и получить кэшбэк" : lang === "en" ? "Sign Up & Earn Cashback" : "Ro‘yxatdan o‘tish va Keshbek olish",
    ctaSubtext:
      lang === "ru"
        ? "Создайте аккаунт за секунды и экономьте с первого заказа"
        : lang === "en"
        ? "Create an account in seconds and start saving on your first purchase"
        : "Bir zumda hisob yarating va birinchi xariddanoq tejashni boshlang",
  },
  chat: {
    bgClass: "guli-promo-bg-chat",
    badge: lang === "ru" ? "24/7 Онлайн Чат" : lang === "en" ? "24/7 Live Chat" : "24/7 Shaxsiy Online Chat",
    badgeColor: "#7dd3fc",
    badgeBg: "rgba(14, 165, 233, 0.35)",
    badgeBorder: "rgba(56, 189, 248, 0.65)",
    glowColor: "rgba(14, 165, 233, 0.45)",
    icon: LiveChatLogoIcon,
    title:
      lang === "ru"
        ? "24/7 Персональный стилист и приватный онлайн чат"
        : lang === "en"
        ? "24/7 Personal Stylist & Private Live Chat"
        : "24/7 Shaxsiy Stilist va Maxfiy Online Chat",
    subtitle:
      lang === "ru"
        ? "Наши стилисты помогут подобрать точный размер и фасон нижнего белья 24/7."
        : lang === "en"
        ? "Professional stylists available 24/7 to assist with sizing, delicate designs, and sets."
        : "O‘lcham, fason va to‘plamlarni tanlashda shaxsiy stilistimiz 24 soat siz bilan muloqotda.",
    urgencyText:
      lang === "ru"
        ? "⚡ Зарегистрированным клиентам личный консультант отвечает в течение 1 минуты!"
        : lang === "en"
        ? "⚡ Registered members receive priority replies within 1 minute!"
        : "⚡ Ro‘yxatdan o‘tgan a'zolarga konsultant birinchi navbatda javob beradi!",
    benefits: [
      {
        emoji: "🔒",
        title: lang === "ru" ? "100% Конфиденциальный диалог" : lang === "en" ? "100% Confidential Dialogue" : "100% Maxfiy va shaxsiy muloqot",
        desc:
          lang === "ru"
            ? "Все вопросы и параметры остаются строго между вами и стилистом."
            : lang === "en"
            ? "All questions and sizing parameters are kept strictly confidential."
            : "Barcha savollaringiz va tanlovingiz qat'iy maxfiy saqlanadi.",
      },
      {
        emoji: "📸",
        title: lang === "ru" ? "Отправка фото и аудио" : lang === "en" ? "Photo & Audio Messages" : "Foto va audio xabarlar almashish",
        desc:
          lang === "ru"
            ? "Присылайте фото понравившихся моделей или голосовые вопросы в чат."
            : lang === "en"
            ? "Share photos of designs or voice notes directly in the chat."
            : "Yoqtirgan modelingiz rasmini yoki ovozli xabaringizni chatga yuboring.",
      },
      {
        emoji: "🧵",
        title: lang === "ru" ? "Точный подбор размера" : lang === "en" ? "Guaranteed Size Match" : "Aniq o‘lcham tanlash",
        desc:
          lang === "ru"
            ? "Консультант подберет модель идеально под ваши параметры."
            : lang === "en"
            ? "Our specialist helps you choose the ideal fit."
            : "Mutaxassisimiz sizga mos tushadigan o‘lchamni aniq tanlab beradi.",
      },
      {
        emoji: "💾",
        title: lang === "ru" ? "Сохранение истории" : lang === "en" ? "Saved Chat History" : "Suhbat tarixi saqlanadi",
        desc:
          lang === "ru"
            ? "Рекомендации и выбранные размеры сохраняются в профиле."
            : lang === "en"
            ? "Past recommendations and sizes remain saved for hassle-free shopping."
            : "Tavsiyalar va yozishmalar shaxsiy kabinetingizda saqlanadi.",
      },
    ],
    ctaText: lang === "ru" ? "Зарегистрироваться и открыть чат" : lang === "en" ? "Sign Up & Open Live Chat" : "Ro‘yxatdan o‘tish va Chatni ochish",
    ctaSubtext:
      lang === "ru"
        ? "Получите быструю консультацию прямо сейчас"
        : lang === "en"
        ? "Connect instantly and get guidance from our personal stylists"
        : "Bir zumda ulaning va shaxsiy stilistdan maslahat oling",
  },
  call: {
    bgClass: "guli-promo-bg-call",
    badge: lang === "ru" ? "Call-Центр & Оператор" : lang === "en" ? "Call-Center & Operator" : "Operator & Call-Center",
    badgeColor: "#86efac",
    badgeBg: "rgba(16, 185, 129, 0.35)",
    badgeBorder: "rgba(74, 222, 128, 0.65)",
    glowColor: "rgba(16, 185, 129, 0.45)",
    icon: CallCenterLogoIcon,
    title:
      lang === "ru"
        ? "Быстрый Call-Центр и поддержка без очередей"
        : lang === "en"
        ? "Priority Call-Center & Direct Customer Support"
        : "Navbatsiz Tezkor Call-Center va Qo‘llab-quvvatlash",
    subtitle:
      lang === "ru"
        ? "Прямой звонок оператору, быстрая проверка чеков и отслеживание курьера."
        : lang === "en"
        ? "Direct phone line to operators, instant receipt verification, and courier updates."
        : "Operator bilan to‘g‘ridan-to‘g‘ri bog‘lanish, to‘lov cheklarini tekshirish va kuryer holati.",
    urgencyText:
      lang === "ru"
        ? "⚡ Обращения зарегистрированных клиентов обрабатываются в первую очередь!"
        : lang === "en"
        ? "⚡ Registered inquiries are prioritized with zero hold time!"
        : "⚡ Ro‘yxatdan o‘tgan mijozlar murojaatlari birinchi navbatda ko‘rib chiqiladi!",
    benefits: [
      {
        emoji: "🚀",
        title: lang === "ru" ? "Соединение без ожидания" : lang === "en" ? "Zero Wait Times" : "Navbatsiz darhol ulanish",
        desc:
          lang === "ru"
            ? "Звонки от авторизованных клиентов принимаются в приоритете."
            : lang === "en"
            ? "Calls and questions are routed directly to frontline support specialists."
            : "Murojaatlaringiz ustuvor tartibda qabul qilinadi.",
      },
      {
        emoji: "🧾",
        title: lang === "ru" ? "Контроль чеков и заказов" : lang === "en" ? "Receipt & Order Control" : "To‘lov cheklari nazorati",
        desc:
          lang === "ru"
            ? "Оператор быстро подтвердит чек и передаст заказ на сборку."
            : lang === "en"
            ? "Operators confirm your receipt quickly and expedite assembly."
            : "Operator chekingizni tezkor tasdiqlab, buyurtmani jo‘natishga tayyorlaydi.",
      },
      {
        emoji: "🛵",
        title: lang === "ru" ? "Быстрое изменение адреса" : lang === "en" ? "Quick Address & Time Change" : "Manzil va vaqtni o‘zgartirish",
        desc:
          lang === "ru"
            ? "Перенесите время доставки или смените адрес одним звонком."
            : lang === "en"
            ? "Change destination or schedule delivery time easily via phone."
            : "Yetkazib berish manzili yoki vaqtini bitta murojaat bilan yangilang.",
      },
      {
        emoji: "🛡️",
        title: lang === "ru" ? "Защита прав покупателя" : lang === "en" ? "Buyer Guarantee & Protection" : "Xaridor huquqlari kafolati",
        desc:
          lang === "ru"
            ? "Оператор лично контролирует качество каждого отправления."
            : lang === "en"
            ? "Dedicated support ensures top product quality and customer rights."
            : "Har bir buyurtma sifati va almashtirish masalasida to‘liq ko‘mak beramiz.",
      },
    ],
    ctaText: lang === "ru" ? "Зарегистрироваться и связаться" : lang === "en" ? "Sign Up & Contact Support" : "Ro‘yxatdan o‘tish va Bog‘lanish",
    ctaSubtext:
      lang === "ru"
        ? "Откройте личный кабинет для премиального обслуживания"
        : lang === "en"
        ? "Create an account to unlock dedicated concierge support"
        : "Shaxsiy kabinet oching va premium yordamdan foydalaning",
  },
  vip: {
    bgClass: "guli-promo-bg-vip",
    badge: lang === "ru" ? "Королевские VIP Привилегии" : lang === "en" ? "Royal VIP Privileges" : "VIP Qirollik Imtiyozlari",
    badgeColor: "#d8b4fe",
    badgeBg: "rgba(168, 85, 247, 0.35)",
    badgeBorder: "rgba(192, 132, 252, 0.65)",
    glowColor: "rgba(168, 85, 247, 0.45)",
    icon: VipCrownLogoIcon,
    title:
      lang === "ru"
        ? "VIP Членство GULI — Королевский уровень сервиса!"
        : lang === "en"
        ? "GULI VIP Membership — Royal Level Service!"
        : "GULI VIP A'zoligi — Qirollik Darajasidagi Xizmat!",
    subtitle:
      lang === "ru"
        ? "При покупках от 2 000 000 сум вы автоматически получаете статус VIP."
        : lang === "en"
        ? "Reach 2,000,000 UZS in total purchases to unlock VIP status and closed club perks."
        : "Jami xaridlaringiz 2 000 000 so‘mga yetganda avtomatik VIP maqomiga o‘tasiz.",
    urgencyText:
      lang === "ru"
        ? "⚡ Зарегистрируйтесь — каждая покупка приближает вас к VIP статусу!"
        : lang === "en"
        ? "⚡ Sign up now — every purchase counts towards your VIP status!"
        : "⚡ Ro‘yxatdan o‘ting — birinchi xariddanoq VIP maqomi sari hisoblanadi!",
    benefits: [
      {
        emoji: "👑",
        title: lang === "ru" ? "Закрытые VIP скидки и акции" : lang === "en" ? "Private VIP Deals & Offers" : "Yopiq VIP chegirmalar",
        desc:
          lang === "ru"
            ? "Эксклюзивные распродажи для участников клуба."
            : lang === "en"
            ? "Access exclusive promotions and elite club prices."
            : "VIP a'zolar uchun maxsus yopiq chegirmalar va aksiyalar.",
      },
      {
        emoji: "🌟",
        title: lang === "ru" ? "Ранний доступ к новинкам" : lang === "en" ? "Early Access to New Drops" : "Yangi kolleksiyalarga erta kirish",
        desc:
          lang === "ru"
            ? "Заказывайте новые премиальные модели до официального релиза."
            : lang === "en"
            ? "Order new collections before general release."
            : "Eksklyuziv to‘plamlarga ommaviy sotuvdan oldin buyurtma bering.",
      },
      {
        emoji: "📦",
        title: lang === "ru" ? "Бесплатная экспресс-доставка" : lang === "en" ? "Free Express Delivery" : "Bepul ekspress yetkazish",
        desc:
          lang === "ru"
            ? "Приоритетная бесплатная доставка для VIP клиентов."
            : lang === "en"
            ? "VIP orders enjoy complimentary priority courier shipping."
            : "VIP mijozlar uchun tezkor va bepul yetkazib berish xizmati.",
      },
      {
        emoji: "🎁",
        title: lang === "ru" ? "Подарки на праздники" : lang === "en" ? "Birthday & Holiday Gifts" : "Bayram va tug‘ilgan kun sovg‘alari",
        desc:
          lang === "ru"
            ? "Персональные подарки и праздничные сертификаты от GULI."
            : lang === "en"
            ? "Curated gift sets and surprise vouchers on special days."
            : "Tug‘ilgan kun va bayramlarda GULI brendidan maxsus sovg‘alar.",
      },
    ],
    ctaText: lang === "ru" ? "Зарегистрироваться и стать VIP" : lang === "en" ? "Sign Up & Become VIP" : "Ro‘yxatdan o‘tish va VIP bo‘lish",
    ctaSubtext:
      lang === "ru"
        ? "Присоединяйтесь и наслаждайтесь привилегиями"
        : lang === "en"
        ? "Join today and enjoy royal perks on all purchases"
        : "Hozir a'zo bo‘ling va imtiyozlardan foydalaning",
  },
});

interface ModernProfileViewProps {
  authUser: AuthUser | null;
  telegramUser?: any;
  userAvatar?: string;
  orders: Order[];
  wishlistCount: number;
  unreadChatCount: number;
  language: Language;
  currency: Currency;
  theme: "light" | "dark";
  onNavigate: (page: any) => void;
  onOpenSettings: () => void;
  onOpenHelp: () => void;
  onOpenSocial: () => void;
  onOpenPromos: () => void;
  onOpenDeliveryTerms: () => void;
  onOpenSizeGuide: () => void;
  onOpenAboutBrand: () => void;
  onExportPdf: () => void;
  onShare: () => void;
  onClearCache: () => void;
  onLogout: () => void;
  onUpdateProfile: (updated: Partial<AuthUser>) => void;
  onSelectOrderFilter?: (filter: "all" | "recent" | "in_progress" | "completed" | "cancelled") => void;
  onOpenAuth?: (tab?: "signin" | "signup") => void;
  isSettingsHubOpen?: boolean;
  onSettingsHubOpenChange?: (open: boolean) => void;
  hasExternalModalOpen?: boolean;
  t: (key: any) => string;
}

export const ModernProfileView: React.FC<ModernProfileViewProps> = ({
  authUser,
  telegramUser,
  userAvatar: canonicalAvatar = "",
  orders,
  wishlistCount,
  unreadChatCount,
  language,
  currency,
  theme,
  onNavigate,
  onOpenSettings,
  onOpenHelp,
  onOpenSocial,
  onOpenPromos,
  onOpenDeliveryTerms,
  onOpenSizeGuide,
  onOpenAboutBrand,
  onExportPdf,
  onShare,
  onClearCache,
  onLogout,
  onUpdateProfile,
  onSelectOrderFilter,
  onOpenAuth,
  isSettingsHubOpen,
  onSettingsHubOpenChange,
  hasExternalModalOpen = false,
  t,
}) => {
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isWalletModalOpen, setIsWalletModalOpen] = useState(false);
  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false);
  const [activePromoModal, setActivePromoModal] = useState<PromoModalType>(null);
  const [activeGuliAiModel, setActiveGuliAiModel] = useState<1 | 2 | null>(null);
  const closeGuliAiModel = useCallback(() => setActiveGuliAiModel(null), []);
  const [internalSettingsPageOpen, setInternalSettingsPageOpen] = useState(false);
  const isProfileSettingsPageOpen = isSettingsHubOpen ?? internalSettingsPageOpen;
  const setIsProfileSettingsPageOpen = useCallback(
    (open: boolean) => {
      if (onSettingsHubOpenChange) onSettingsHubOpenChange(open);
      else setInternalSettingsPageOpen(open);
    },
    [onSettingsHubOpenChange]
  );
  const [avatarError, setAvatarError] = useState<string | null>(null);

  const isRu = language === "ru";
  const isEn = language === "en";

  const isAuthenticated = Boolean(authUser?.id || telegramUser?.id);
  const userKey = authUser?.id || (telegramUser?.id ? `tg_${telegramUser.id}` : "");

  // Clean up legacy global avatar keys once so they never leak across accounts
  useEffect(() => {
    try {
      localStorage.removeItem("guli_custom_avatar");
      localStorage.removeItem("guli_avatar_url");
      localStorage.removeItem("guli_customer_photo");
    } catch {}
  }, []);

  // Close open dialogs/sheets cleanly on Escape
  useEffect(() => {
    const anyModalOpen =
      isProfileSettingsPageOpen ||
      Boolean(activePromoModal) ||
      activeGuliAiModel !== null ||
      isEditModalOpen ||
      isWalletModalOpen ||
      isLogoutConfirmOpen;
    if (!anyModalOpen) return;

    const handleEsc = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (hasExternalModalOpen) return;
      if (activeGuliAiModel !== null) setActiveGuliAiModel(null);
      else if (activePromoModal) setActivePromoModal(null);
      else if (isEditModalOpen) setIsEditModalOpen(false);
      else if (isWalletModalOpen) setIsWalletModalOpen(false);
      else if (isLogoutConfirmOpen) setIsLogoutConfirmOpen(false);
      else if (isProfileSettingsPageOpen) setIsProfileSettingsPageOpen(false);
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [
    hasExternalModalOpen,
    isProfileSettingsPageOpen,
    setIsProfileSettingsPageOpen,
    activePromoModal,
    activeGuliAiModel,
    isEditModalOpen,
    isWalletModalOpen,
    isLogoutConfirmOpen,
  ]);

  // Keep synced with root data-theme attribute for card artwork contrast
  const [activeTheme, setActiveTheme] = useState<"light" | "dark">(() => {
    if (typeof document !== "undefined") {
      const domTheme = document.documentElement.getAttribute("data-theme");
      if (domTheme === "dark" || domTheme === "light") return domTheme;
    }
    return theme || "light";
  });

  useEffect(() => {
    if (theme === "dark" || theme === "light") {
      setActiveTheme(theme);
    }
  }, [theme]);

  useEffect(() => {
    const handleThemeChange = (e: Event) => {
      const detail = (e as CustomEvent<"light" | "dark">).detail;
      const mode =
        detail ||
        (typeof document !== "undefined" && document.documentElement.getAttribute("data-theme")) ||
        "light";
      if (mode === "dark" || mode === "light") {
        setActiveTheme(mode);
      }
    };
    window.addEventListener("guli_theme_changed", handleThemeChange);

    let observer: MutationObserver | null = null;
    if (typeof MutationObserver !== "undefined" && typeof document !== "undefined") {
      observer = new MutationObserver(() => {
        const domTheme = document.documentElement.getAttribute("data-theme");
        if (domTheme === "dark" || domTheme === "light") {
          setActiveTheme(domTheme);
        }
      });
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-theme"],
      });
    }

    return () => {
      window.removeEventListener("guli_theme_changed", handleThemeChange);
      if (observer) observer.disconnect();
    };
  }, []);

  const isDark = activeTheme === "dark";

  // Resolve avatar safely: respect scoped custom photo override or canonical R2 URL
  const resolveEffectiveAvatar = useCallback(() => {
    try {
      if (userKey) {
        const explicitlyRemoved = localStorage.getItem(`guli_avatar_removed_${userKey}`) === "1";
        const scopedSaved = localStorage.getItem(`guli_avatar_${userKey}`) || "";
        if (scopedSaved && isSafeAvatarUrl(scopedSaved)) {
          return scopedSaved;
        }
        if (explicitlyRemoved) {
          return "";
        }
      }
    } catch {}
    // The Telegram bot login can populate telegramUser.photo_url even when
    // the canonical auth profile has not yet received its avatar fields.
    // Use that same R2-backed Telegram avatar as a final server-side fallback.
    const serverCandidate = String(
      canonicalAvatar ||
      authUser?.telegram_photo_url ||
      authUser?.avatar_url ||
      telegramUser?.photo_url ||
      ""
    );
    return isR2AvatarUrl(serverCandidate) ? serverCandidate : "";
  }, [canonicalAvatar, authUser?.telegram_photo_url, authUser?.avatar_url, telegramUser?.photo_url, userKey]);

  const [currentAvatar, setCurrentAvatar] = useState<string>(() => resolveEffectiveAvatar());
  const [editAvatar, setEditAvatar] = useState<string>(() => resolveEffectiveAvatar());

  useEffect(() => {
    const next = resolveEffectiveAvatar();
    setCurrentAvatar(next);
    setEditAvatar(next);
  }, [resolveEffectiveAvatar]);

  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editBirthDate, setEditBirthDate] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  const displayName =
    authUser?.full_name ||
    [telegramUser?.first_name, telegramUser?.last_name].filter(Boolean).join(" ") ||
    (userKey ? localStorage.getItem(`guli_name_${userKey}`) : "") ||
    (isRu ? "Покупатель" : isEn ? "Customer" : "Mijoz");

  const telegramUsername =
    (authUser?.telegram_username || telegramUser?.username || "")
      .toString()
      .trim()
      .replace(/^@+/, "") || null;

  const userPhone =
    authUser?.phone ||
    (userKey ? localStorage.getItem(`guli_phone_${userKey}`) : "") ||
    "+998 -- --- -- --";

  const userAvatar = isSafeAvatarUrl(currentAvatar) ? currentAvatar : "";

  const formatPrice = (val: number) => formatUzsPrice(val, language);

  // Order & Loyalty metrics via shared pure calculation helper
  const metrics = useMemo(() => calculateOrderSummary(orders), [orders]);

  const [savedPromosCount, setSavedPromosCount] = useState<number>(() =>
    typeof window !== "undefined"
      ? countSavedPromos(
          localStorage.getItem("guli_added_promos"),
          localStorage.getItem("guli_deleted_promos")
        )
      : 0
  );

  useEffect(() => {
    const refreshSavedPromoCount = () => {
      setSavedPromosCount(
        countSavedPromos(
          localStorage.getItem("guli_added_promos"),
          localStorage.getItem("guli_deleted_promos")
        )
      );
    };
    refreshSavedPromoCount();
    window.addEventListener("storage", refreshSavedPromoCount);
    window.addEventListener("guli-promos-changed", refreshSavedPromoCount);
    window.addEventListener("focus", refreshSavedPromoCount);
    return () => {
      window.removeEventListener("storage", refreshSavedPromoCount);
      window.removeEventListener("guli-promos-changed", refreshSavedPromoCount);
      window.removeEventListener("focus", refreshSavedPromoCount);
    };
  }, []);

  const openEditModal = () => {
    const currentName =
      authUser?.full_name ||
      (userKey ? localStorage.getItem(`guli_name_${userKey}`) : "") ||
      (displayName === "Mijoz" || displayName === "Покупатель" || displayName === "Customer"
        ? ""
        : displayName);
    setEditName(currentName);

    const currentPhone =
      authUser?.phone ||
      (userKey ? localStorage.getItem(`guli_phone_${userKey}`) : "") ||
      (userPhone === "+998 -- --- -- --" ? "" : userPhone);
    setEditPhone(currentPhone);

    const currentDob =
      (authUser as any)?.birth_date ||
      (userKey ? localStorage.getItem(`guli_dob_${userKey}`) : "") ||
      localStorage.getItem("guli_birth_date") ||
      "";
    setEditBirthDate(currentDob);
    setEditAvatar(userAvatar);
    setAvatarError(null);
    setIsEditModalOpen(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const trimmedName = editName.trim();
      const trimmedPhone = editPhone.trim();
      const trimmedDob = editBirthDate.trim();
      const { firstName: fName, lastName: lName } = splitFullName(trimmedName);

      if (userKey) {
        localStorage.setItem(`guli_name_${userKey}`, trimmedName);
        localStorage.setItem(`guli_phone_${userKey}`, trimmedPhone);
        localStorage.setItem(`guli_dob_${userKey}`, trimmedDob);
        if (editAvatar && isSafeAvatarUrl(editAvatar)) {
          localStorage.setItem(`guli_avatar_${userKey}`, editAvatar);
          localStorage.removeItem(`guli_avatar_removed_${userKey}`);
        } else {
          localStorage.removeItem(`guli_avatar_${userKey}`);
          localStorage.setItem(`guli_avatar_removed_${userKey}`, "1");
        }
      }

      if (fName) localStorage.setItem("guli_first_name", fName);
      if (lName) localStorage.setItem("guli_last_name", lName);
      if (trimmedPhone) localStorage.setItem("guli_phone", trimmedPhone);
      if (trimmedDob) localStorage.setItem("guli_birth_date", trimmedDob);

      window.dispatchEvent(
        new CustomEvent("guli_profile_updated", {
          detail: {
            fullName: trimmedName,
            firstName: fName,
            lastName: lName,
            phone: trimmedPhone,
            birthDate: trimmedDob,
            avatar: editAvatar,
          },
        })
      );
      window.dispatchEvent(
        new CustomEvent("guli_avatar_updated", { detail: { avatar: editAvatar } })
      );
      setCurrentAvatar(editAvatar);

      const token = localStorage.getItem("guli_access_token");
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const tgData = (window as any).Telegram?.WebApp?.initData;
      if (tgData) headers["X-Telegram-Init-Data"] = tgData;

      await fetch(buildApiUrl("/api/customer/profile"), {
        method: "PUT",
        headers,
        body: JSON.stringify({
          full_name: trimmedName,
          phone: trimmedPhone,
          avatar_url: null,
          birth_date: trimmedDob || null,
        }),
      }).catch(() => null);

      onUpdateProfile({
        full_name: trimmedName,
        phone: trimmedPhone,
        ...(isR2AvatarUrl(editAvatar) ? { avatar_url: editAvatar } : {}),
        ...(trimmedDob ? { birth_date: trimmedDob } : {}),
      } as any);

      setIsEditModalOpen(false);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAvatarFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const validationError = validateAvatarFile(file, language);
    if (validationError) {
      setAvatarError(validationError);
      return;
    }

    setAvatarError(null);
    const reader = new FileReader();
    reader.onload = (event) => {
      const rawDataUrl = String(event.target?.result || "");
      if (!rawDataUrl) return;
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const maxDim = 320;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > maxDim) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          }
        } else if (height > maxDim) {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          setEditAvatar(canvas.toDataURL("image/jpeg", 0.85));
        } else {
          setEditAvatar(rawDataUrl);
        }
      };
      img.onerror = () => {
        setAvatarError(
          isRu
            ? "Не удалось загрузить выбранное изображение."
            : isEn
            ? "Could not load the selected image."
            : "Tanlangan rasmni ochib bo‘lmadi."
        );
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  const openOrderStatusFilter = (filter: "all" | "in_progress" | "completed") => {
    if (onSelectOrderFilter) onSelectOrderFilter(filter);
    onNavigate("orders");
  };

  const promoData = useMemo(() => getPromoModalData(language), [language]);

  return (
    <main className="page modernProfilePage">
      {/* FULL-SCREEN SETTINGS HUB */}
      {isProfileSettingsPageOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="profileSettingsPage"
            role="dialog"
            aria-modal="true"
            aria-label={t("settings")}
          >
            <header className="profileSettingsPageHeader">
              <button
                type="button"
                className="profileSettingsBackBtn"
                onClick={() => setIsProfileSettingsPageOpen(false)}
                aria-label={t("back")}
              >
                <ArrowLeft size={20} strokeWidth={2.2} />
              </button>
              <div className="profileSettingsHeaderText">
                <span className="profileSettingsHeaderEyebrow">GULI MARKET</span>
                <h1>{t("settings")}</h1>
              </div>
              <span className="profileSettingsHeaderBadge" aria-hidden="true">
                <Settings size={20} strokeWidth={2} />
              </span>
            </header>

            <div className="profileSettingsPageBody">
              {/* Customer Care & Contact Section */}
              <section className="profileSection">
                <h2 className="gpSectionHeading">
                  <MessageCircle size={13} strokeWidth={2.4} />
                  <span>{t("service_and_contact")}</span>
                </h2>

                <div className="gpMenuGroup">
                  {isAuthenticated && (
                    <>
                      <button
                        type="button"
                        className="menuRow"
                        id="profile-chat-btn"
                        onClick={() => onNavigate("chat")}
                      >
                        <span className="gpMenuIconBox">
                          <MessageCircle size={19} strokeWidth={2} />
                        </span>
                        <div className="gpMenuBody">
                          <div className="gpMenuTitleRow">
                            <b className="gpMenuTitle">GULI Chat</b>
                            {unreadChatCount > 0 && (
                              <span className="gpMenuUnreadDot gpTabularNums">
                                {unreadChatCount}
                              </span>
                            )}
                          </div>
                          <small className="gpMenuSub">{t("guli_chat_sub")}</small>
                        </div>
                        <ChevronRight size={18} className="gpMenuChevron" />
                      </button>

                      <button
                        type="button"
                        className="menuRow"
                        id="profile-help-btn"
                        onClick={onOpenHelp}
                      >
                        <span className="gpMenuIconBox">
                          <PhoneCall size={19} strokeWidth={2} />
                        </span>
                        <div className="gpMenuBody">
                          <b className="gpMenuTitle">{t("help_support")}</b>
                          <small className="gpMenuSub">{t("help_support_sub")}</small>
                        </div>
                        <ChevronRight size={18} className="gpMenuChevron" />
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    className="menuRow"
                    id="profile-size-guide-btn"
                    onClick={onOpenSizeGuide}
                  >
                    <span className="gpMenuIconBox">
                      <Ruler size={19} strokeWidth={2} />
                    </span>
                    <div className="gpMenuBody">
                      <b className="gpMenuTitle">{t("size_guide")}</b>
                      <small className="gpMenuSub">{t("size_guide_sub")}</small>
                    </div>
                    <ChevronRight size={18} className="gpMenuChevron" />
                  </button>

                  <button
                    type="button"
                    className="menuRow"
                    id="profile-delivery-terms-btn"
                    onClick={onOpenDeliveryTerms}
                  >
                    <span className="gpMenuIconBox">
                      <Truck size={19} strokeWidth={2} />
                    </span>
                    <div className="gpMenuBody">
                      <b className="gpMenuTitle">{t("delivery_and_returns")}</b>
                      <small className="gpMenuSub">{t("delivery_and_returns_sub")}</small>
                    </div>
                    <ChevronRight size={18} className="gpMenuChevron" />
                  </button>

                  <button
                    type="button"
                    className="menuRow"
                    id="profile-about-brand-btn"
                    onClick={onOpenAboutBrand}
                  >
                    <span className="gpMenuIconBox">
                      <Crown size={19} strokeWidth={2} />
                    </span>
                    <div className="gpMenuBody">
                      <b className="gpMenuTitle">{t("about_guli")}</b>
                      <small className="gpMenuSub">{t("about_guli_sub")}</small>
                    </div>
                    <ChevronRight size={18} className="gpMenuChevron" />
                  </button>

                  <button
                    type="button"
                    className="menuRow"
                    id="profile-social-btn"
                    onClick={onOpenSocial}
                  >
                    <span className="gpMenuIconBox">
                      <Globe size={19} strokeWidth={2} />
                    </span>
                    <div className="gpMenuBody">
                      <b className="gpMenuTitle">{t("social_media")}</b>
                      <small className="gpMenuSub">{t("social_media_sub")}</small>
                    </div>
                    <ChevronRight size={18} className="gpMenuChevron" />
                  </button>
                </div>
              </section>

              {/* GULI AI 3D ASSISTANTS — inside Profile Settings */}
              <section className="profileSection guliAiProfileSection">
                <h2 className="gpSectionHeading">
                  <Sparkles size={13} strokeWidth={2.4} />
                  <span>GULI AI</span>
                </h2>
                <div className="gpMenuGroup">
                  <button
                    type="button"
                    className="menuRow"
                    id="profile-guli-ai-1-btn"
                    onClick={() => setActiveGuliAiModel(1)}
                  >
                    <span className="gpMenuIconBox guliAiModelIcon"><Sparkles size={19} strokeWidth={2} /></span>
                    <div className="gpMenuBody">
                      <b className="gpMenuTitle">Guli AI</b>
                      <small className="gpMenuSub">3D yordamchi modelini ochish</small>
                    </div>
                    <span className="guliAiModelNumber">01</span>
                    <ChevronRight size={18} className="gpMenuChevron" />
                  </button>
                  <button
                    type="button"
                    className="menuRow"
                    id="profile-guli-ai-2-btn"
                    onClick={() => setActiveGuliAiModel(2)}
                  >
                    <span className="gpMenuIconBox guliAiModelIcon is-second"><Sparkles size={19} strokeWidth={2} /></span>
                    <div className="gpMenuBody">
                      <b className="gpMenuTitle">Gulii AI 2</b>
                      <small className="gpMenuSub">Ikkinchi 3D yordamchi modelini ochish</small>
                    </div>
                    <span className="guliAiModelNumber">02</span>
                    <ChevronRight size={18} className="gpMenuChevron" />
                  </button>
                </div>
              </section>

              {/* Settings & Account Security Section */}
              <section className="profileSection">
                <h2 className="gpSectionHeading">
                  <Settings size={13} strokeWidth={2.4} />
                  <span>{t("settings_and_account")}</span>
                </h2>

                <div className="gpMenuGroup">
                  <button
                    type="button"
                    className="menuRow"
                    id="profile-settings-btn"
                    onClick={onOpenSettings}
                  >
                    <span className="gpMenuIconBox">
                      <Settings size={19} strokeWidth={2} />
                    </span>
                    <div className="gpMenuBody">
                      <b className="gpMenuTitle">{t("settings")}</b>
                      <small className="gpMenuSub">
                        {theme === "dark" ? t("theme_dark") : t("theme_light")} · {currency} ·{" "}
                        {language.toUpperCase()}
                      </small>
                    </div>
                    <ChevronRight size={18} className="gpMenuChevron" />
                  </button>

                  <button
                    type="button"
                    className="menuRow"
                    id="profile-share-btn"
                    onClick={onShare}
                  >
                    <span className="gpMenuIconBox">
                      <Share2 size={19} strokeWidth={2} />
                    </span>
                    <div className="gpMenuBody">
                      <b className="gpMenuTitle">{t("share_guli")}</b>
                      <small className="gpMenuSub">{t("share_guli_sub")}</small>
                    </div>
                    <ChevronRight size={18} className="gpMenuChevron" />
                  </button>

                  <button
                    type="button"
                    className="menuRow"
                    id="profile-clear-cache-btn"
                    onClick={onClearCache}
                  >
                    <span className="gpMenuIconBox">
                      <Trash2 size={19} strokeWidth={2} />
                    </span>
                    <div className="gpMenuBody">
                      <b className="gpMenuTitle">{t("clear_cache")}</b>
                      <small className="gpMenuSub">{t("clear_cache_sub")}</small>
                    </div>
                    <ChevronRight size={18} className="gpMenuChevron" />
                  </button>

                  {authUser && (
                    <button
                      type="button"
                      className="menuRow gpMenuRowDanger"
                      id="profile-logout-btn"
                      onClick={() => setIsLogoutConfirmOpen(true)}
                    >
                      <span className="gpMenuIconBox">
                        <LogOut size={19} strokeWidth={2} />
                      </span>
                      <div className="gpMenuBody">
                        <b className="gpMenuTitle">{t("logout_btn")}</b>
                        <small className="gpMenuSub">{t("logout_btn_sub")}</small>
                      </div>
                      <ChevronRight size={18} className="gpMenuChevron" />
                    </button>
                  )}
                </div>
              </section>
            </div>
          </div>,
          document.body
        )}

      {!isAuthenticated ? (
        /* GUEST WELCOME & BENEFITS SHOWCASE */
        <section className="gpGuestCard">
          <div className="gpGuestGlowTop" aria-hidden="true" />
          <div className="gpGuestGlowBottom" aria-hidden="true" />

          <div className="gpGuestLogoRing guli-brand-circle-logo">
            <img
              src={GULI_LOGO_BASE64}
              alt="GULI Logo"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = "none";
              }}
            />
          </div>

          <h2 className="gpGuestTitle">{t("welcome_title")}</h2>

          <div className="gpGuestBenefitsGrid">
            <button
              type="button"
              onClick={() => setActivePromoModal("cashback")}
              className="guli-promo-interactive-card gpPromoCard"
            >
              <div className="guli-promo-bg-cashback gpPromoCardBg" aria-hidden="true" />
              <div className="gpPromoCardScrim" aria-hidden="true" />
              <div className="gpPromoCardIcon">
                <CashbackLogoIcon size={22} />
              </div>
              <div className="gpPromoCardText">
                <div className="gpPromoCardTitle">{t("card_cashback_title")}</div>
                <div className="gpPromoCardSub">{t("card_cashback_sub")}</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActivePromoModal("chat")}
              className="guli-promo-interactive-card gpPromoCard"
            >
              <div className="guli-promo-bg-chat gpPromoCardBg" aria-hidden="true" />
              <div className="gpPromoCardScrim" aria-hidden="true" />
              <div className="gpPromoCardIcon">
                <LiveChatLogoIcon size={22} />
              </div>
              <div className="gpPromoCardText">
                <div className="gpPromoCardTitle">{t("card_chat_title")}</div>
                <div className="gpPromoCardSub">{t("card_chat_sub")}</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActivePromoModal("call")}
              className="guli-promo-interactive-card gpPromoCard"
            >
              <div className="guli-promo-bg-call gpPromoCardBg" aria-hidden="true" />
              <div className="gpPromoCardScrim" aria-hidden="true" />
              <div className="gpPromoCardIcon">
                <CallCenterLogoIcon size={22} />
              </div>
              <div className="gpPromoCardText">
                <div className="gpPromoCardTitle">{t("card_call_title")}</div>
                <div className="gpPromoCardSub">{t("card_call_sub")}</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActivePromoModal("vip")}
              className="guli-promo-interactive-card gpPromoCard"
            >
              <div className="guli-promo-bg-vip gpPromoCardBg" aria-hidden="true" />
              <div className="gpPromoCardScrim" aria-hidden="true" />
              <div className="gpPromoCardIcon">
                <VipCrownLogoIcon size={22} />
              </div>
              <div className="gpPromoCardText">
                <div className="gpPromoCardTitle">{t("card_vip_title")}</div>
                <div className="gpPromoCardSub">{t("card_vip_sub")}</div>
              </div>
            </button>
          </div>

          <button
            type="button"
            onClick={() => onOpenAuth?.("signin")}
            id="guest-telegram-login-btn"
            className="gpGuestLoginBtn"
          >
            <TelegramLogoIcon size={22} />
            <span>{t("tg_login_btn")}</span>
          </button>
        </section>
      ) : (
        <>
          {/* 1. AUTHENTICATED MEMBER CARD (VIP Gold or Signature Day/Night Premium Card) */}
          {metrics.isVip ? (
            <section className="vipGlowingCard gpHeroCard gpHeroCardVip">
              <div className="gpHeroTopRow">
                <span className="gpHeroTierEyebrow">{t("vip_gold_status")}</span>
                <button
                  type="button"
                  onClick={openEditModal}
                  aria-label={t("edit_profile")}
                  title={t("edit_profile")}
                  className="gpHeroEditBtn"
                >
                  <Pencil size={17} strokeWidth={2} />
                </button>
              </div>

              <div className="gpHeroIdentityRow">
                <div className="gpAvatarFrame">
                  {userAvatar ? (
                    <img src={userAvatar} alt={displayName} className="gpAvatarImg" />
                  ) : (
                    <div className="gpAvatarFallback">
                      {displayName.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <span className="gpAvatarVipStar" title="VIP">
                    ★
                  </span>
                </div>

                <div className="gpIdentityMeta">
                  <h1 className="gpIdentityName">{displayName}</h1>
                  {telegramUsername && (
                    <p className="gpIdentityHandle">@{telegramUsername}</p>
                  )}
                  <p className="gpIdentityPhone gpTabularNums">
                    <Phone size={12} strokeWidth={2.2} />
                    <span>{userPhone}</span>
                  </p>
                </div>
              </div>

              <div className="vipPurchaseCashbackSummary gpTabularNums">
                <div>
                  <span>{t("verified_purchases")}</span>{" "}
                  <b>{formatPrice(metrics.realTotalSpent)}</b>
                </div>
                <div>
                  <span>{t("cashback_label")}</span>{" "}
                  <b style={{ color: "#fef08a" }}>{formatPrice(metrics.cashbackBalance)}</b>
                </div>
              </div>
            </section>
          ) : (
            <section className="gpHeroCard">
              <div className="gpHeroBgWrap" aria-hidden="true">
                <div className="guli-premium-card-bg-night gpHeroBgLayer is-night" />
                <div className="guli-premium-card-bg-day gpHeroBgLayer is-day" />
                <div className="gpHeroScrim" />
              </div>

              <div className="gpHeroTopRow">
                <span className="gpHeroTierEyebrow">GULI PREMIUM</span>
                <button
                  type="button"
                  onClick={openEditModal}
                  aria-label={t("edit_profile")}
                  title={t("edit_profile")}
                  className="gpHeroEditBtn"
                >
                  <Pencil size={17} strokeWidth={2} />
                </button>
              </div>

              <div className="gpHeroIdentityRow">
                <div className="gpAvatarFrame">
                  {userAvatar ? (
                    <img src={userAvatar} alt={displayName} className="gpAvatarImg" />
                  ) : (
                    <div className="gpAvatarFallback">
                      {displayName.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <span className="gpAvatarStatusDot" />
                </div>

                <div className="gpIdentityMeta">
                  <h1 className="gpIdentityName">{displayName}</h1>
                  {telegramUsername && (
                    <p className="gpIdentityHandle">@{telegramUsername}</p>
                  )}
                  <p className="gpIdentityPhone gpTabularNums">
                    <Phone size={12} strokeWidth={2.2} />
                    <span>{userPhone}</span>
                  </p>
                </div>
              </div>

              <div className="gpVipProgressWrap gpTabularNums">
                <div className="gpVipProgressHeader">
                  <span>
                    VIP: <b>{metrics.vipProgressPercent}%</b> ({formatPrice(metrics.realTotalSpent)})
                  </span>
                  <span>
                    {isRu ? "Цель:" : isEn ? "Goal:" : "Maqsad:"} {formatPrice(VIP_THRESHOLD_UZS)}
                  </span>
                </div>
                <div className="gpVipTrack">
                  <div
                    className="gpVipFill"
                    style={{ width: `${metrics.vipProgressPercent}%` }}
                  />
                </div>
                <div className="gpVipHint">
                  {isRu
                    ? `До статуса VIP и бесплатной экспресс-доставки осталось ${formatPrice(metrics.remainingForVip)}.`
                    : isEn
                    ? `Spend ${formatPrice(metrics.remainingForVip)} more for VIP status and free express delivery.`
                    : `VIP maqomi va bepul ekspress yetkazish uchun yana ${formatPrice(metrics.remainingForVip)} xarid yetarli.`}
                </div>
              </div>
            </section>
          )}

          {/* 2. QUICK SUMMARY TILES (Cashback · Promos · Wishlist) */}
          <section className="gpQuickGrid">
            <button
              type="button"
              className="profileQuickActionCard"
              onClick={() => setIsWalletModalOpen(true)}
            >
              <span className="gpQuickIconWell is-cashback">
                <Wallet size={18} strokeWidth={2.1} />
              </span>
              <b className="gpQuickValue is-cashback gpTabularNums">
                {formatPrice(metrics.cashbackBalance)}
              </b>
              <span className="gpQuickLabel">{t("cashback_balance_label")}</span>
            </button>

            <button
              type="button"
              className="profileQuickActionCard"
              onClick={onOpenPromos}
            >
              <span className="gpQuickIconWell is-promos">
                <Ticket size={18} strokeWidth={2.1} />
              </span>
              <b className="gpQuickValue gpTabularNums">
                {isRu
                  ? `${savedPromosCount} акт.`
                  : isEn
                  ? `${savedPromosCount} active`
                  : `${savedPromosCount} ${t("active_promos_count_label")}`}
              </b>
              <span className="gpQuickLabel">{t("promos_label")}</span>
            </button>

            <button
              type="button"
              className="profileQuickActionCard"
              onClick={() => onNavigate("wishlist")}
            >
              <span className="gpQuickIconWell is-wishlist">
                <Heart size={18} strokeWidth={2.1} />
              </span>
              <b className="gpQuickValue gpTabularNums">
                {isRu ? `${wishlistCount} шт.` : isEn ? `${wishlistCount}` : `${wishlistCount} ta`}
              </b>
              <span className="gpQuickLabel">{t("wishlist_label")}</span>
            </button>
          </section>

          {/* 3. ORDERS STATUS TRACKER */}
          <section className="gpTrackerCard">
            <div className="gpTrackerHeader">
              <div>
                <h2 className="gpTrackerTitle">{t("orders_status_widget_title")}</h2>
                <span className="gpTrackerSubtitle gpTabularNums">
                  {t("total_orders_count")} {metrics.totalOrders} {t("orders_unit")}
                </span>
              </div>
              <button
                type="button"
                className="profileInlineActionButton"
                onClick={() => openOrderStatusFilter("all")}
              >
                <span>{t("see_all")}</span>
                <ChevronRight size={14} strokeWidth={2.4} />
              </button>
            </div>

            <div className="gpOrderStatusGrid">
              <button
                type="button"
                className="profileOrderStatusButton"
                onClick={() => openOrderStatusFilter("in_progress")}
              >
                <span className="gpOrderIconDot is-pending">
                  <Clock size={16} strokeWidth={2.2} />
                </span>
                <b className="gpOrderStatusCount gpTabularNums">{metrics.awaitingCount}</b>
                <span className="gpOrderStatusLabel">{t("status_pending")}</span>
              </button>

              <button
                type="button"
                className="profileOrderStatusButton"
                onClick={() => openOrderStatusFilter("in_progress")}
              >
                <span className="gpOrderIconDot is-assembling">
                  <Package size={16} strokeWidth={2.2} />
                </span>
                <b className="gpOrderStatusCount gpTabularNums">{metrics.assemblingCount}</b>
                <span className="gpOrderStatusLabel">{t("status_assembling")}</span>
              </button>

              <button
                type="button"
                className="profileOrderStatusButton"
                onClick={() => openOrderStatusFilter("in_progress")}
              >
                <span className="gpOrderIconDot is-shipping">
                  <Truck size={16} strokeWidth={2.2} />
                </span>
                <b className="gpOrderStatusCount gpTabularNums">{metrics.onTheWayCount}</b>
                <span className="gpOrderStatusLabel">{t("status_on_the_way")}</span>
              </button>

              <button
                type="button"
                className="profileOrderStatusButton"
                onClick={() => openOrderStatusFilter("completed")}
              >
                <span className="gpOrderIconDot is-delivered">
                  <CheckCircle2 size={16} strokeWidth={2.2} />
                </span>
                <b className="gpOrderStatusCount gpTabularNums">{metrics.deliveredCount}</b>
                <span className="gpOrderStatusLabel">{t("status_delivered")}</span>
              </button>
            </div>
          </section>

          {/* 4. STRUCTURED SHOPPING & DATA MENU */}
          <section className="profileSection">
            <h2 className="gpSectionHeading">
              <ShoppingBag size={13} strokeWidth={2.4} />
              <span>{t("orders_and_data")}</span>
            </h2>

            <div className="gpMenuGroup">
              <button
                type="button"
                className="menuRow"
                id="profile-orders-btn"
                onClick={() => onNavigate("orders")}
              >
                <span className="gpMenuIconBox">
                  <Package size={19} strokeWidth={2} />
                </span>
                <div className="gpMenuBody">
                  <b className="gpMenuTitle">{t("my_orders")}</b>
                  <small className="gpMenuSub gpTabularNums">
                    {t("my_orders_sub")} ({metrics.totalOrders})
                  </small>
                </div>
                <ChevronRight size={18} className="gpMenuChevron" />
              </button>

              {orders.length > 0 && (
                <button
                  type="button"
                  className="menuRow"
                  id="profile-pdf-btn"
                  onClick={onExportPdf}
                >
                  <span className="gpMenuIconBox">
                    <FileText size={19} strokeWidth={2} />
                  </span>
                  <div className="gpMenuBody">
                    <b className="gpMenuTitle">{t("pdf_report")}</b>
                    <small className="gpMenuSub">{t("pdf_report_sub")}</small>
                  </div>
                  <ChevronRight size={18} className="gpMenuChevron" />
                </button>
              )}

              <button
                type="button"
                className="menuRow"
                id="profile-wishlist-btn"
                onClick={() => onNavigate("wishlist")}
              >
                <span className="gpMenuIconBox">
                  <Heart size={19} strokeWidth={2} />
                </span>
                <div className="gpMenuBody">
                  <b className="gpMenuTitle">{t("my_wishlist")}</b>
                  <small className="gpMenuSub gpTabularNums">
                    {isRu
                      ? `${wishlistCount} сохраненных товаров`
                      : isEn
                      ? `${wishlistCount} saved items`
                      : `${wishlistCount} ${t("my_wishlist_sub")}`}
                  </small>
                </div>
                <ChevronRight size={18} className="gpMenuChevron" />
              </button>

              <button
                type="button"
                className="menuRow"
                id="profile-addresses-btn"
                onClick={() => onNavigate("addresses")}
              >
                <span className="gpMenuIconBox">
                  <MapPin size={19} strokeWidth={2} />
                </span>
                <div className="gpMenuBody">
                  <b className="gpMenuTitle">{t("my_addresses")}</b>
                  <small className="gpMenuSub">{t("my_addresses_sub")}</small>
                </div>
                <ChevronRight size={18} className="gpMenuChevron" />
              </button>

              <button
                type="button"
                className="menuRow"
                id="profile-promos-btn"
                onClick={onOpenPromos}
              >
                <span className="gpMenuIconBox">
                  <Tag size={19} strokeWidth={2} />
                </span>
                <div className="gpMenuBody">
                  <b className="gpMenuTitle">{t("promos_coupons")}</b>
                  <small className="gpMenuSub">{t("promos_coupons_sub")}</small>
                </div>
                <ChevronRight size={18} className="gpMenuChevron" />
              </button>
            </div>
          </section>
        </>
      )}

      {/* SETTINGS HUB LAUNCH BUTTON */}
      <button
        type="button"
        className="profileSettingsLaunch"
        onClick={() => setIsProfileSettingsPageOpen(true)}
        aria-label={t("settings")}
      >
        <div className="gpSettingsLaunchLeft">
          <span className="gpMenuIconBox">
            <Settings size={19} strokeWidth={2} />
          </span>
          <div>
            <span>{t("settings")}</span>
            <span className="gpSettingsLaunchSub">
              {t("service_and_contact")} · {language.toUpperCase()} · {currency}
            </span>
          </div>
        </div>
        <ChevronRight size={19} className="gpMenuChevron" />
      </button>

      {/* SOCIAL PROMO STRIP */}
      <section aria-label={t("social_media")} className="profileMainSocialPromo">
        <SocialPromoSection
          language={language}
          variant="pill"
          maxRows={3}
          isDark={isDark}
        />
      </section>

      {/* 3D VIEWER IS LOADED ONLY AFTER A MODEL BUTTON IS PRESSED */}
      {activeGuliAiModel !== null && (
        <Suspense fallback={<div className="guliAiViewerLoadingFallback">Guli AI yuklanmoqda…</div>}>
          <GuliAiModelViewer model={activeGuliAiModel} onClose={closeGuliAiModel} />
        </Suspense>
      )}

      {/* MODAL 1: EDIT PROFILE MODAL */}
      {isEditModalOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            id="profile-edit-modal-overlay"
            className="guliProfileModalOverlay"
            role="dialog"
            aria-modal="true"
            aria-labelledby="profile-edit-modal-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsEditModalOpen(false);
            }}
          >
            <div id="profile-edit-modal-card" className="gpModalCard guli-profile-edit-modal">
              <div className="gpModalHeader">
                <div className="gpModalHeaderLead">
                  <div className="gpModalHeaderIcon">
                    <Sparkles size={18} strokeWidth={2.2} />
                  </div>
                  <div>
                    <h3 id="profile-edit-modal-title">
                      {isRu ? "Редактировать профиль" : isEn ? "Edit Profile" : "Profilni tahrirlash"}
                    </h3>
                    <p>
                      {isRu
                        ? "Личные данные покупателя"
                        : isEn
                        ? "Personal customer details"
                        : "Shaxsiy ma'lumotlaringiz"}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  id="profile-edit-modal-close"
                  className="gpModalCloseBtn"
                  onClick={() => setIsEditModalOpen(false)}
                  aria-label={t("close")}
                >
                  <X size={18} strokeWidth={2.2} />
                </button>
              </div>

              <div className="gpInfoBanner">
                <Sparkles size={16} strokeWidth={2.1} style={{ flexShrink: 0, marginTop: "1px" }} />
                <span>
                  {isRu
                    ? "Имя, телефон и дата рождения автоматически подставляются при оформлении заказа."
                    : isEn
                    ? "Your name, phone, and birthday automatically pre-fill during checkout."
                    : "Kiritilgan ism, telefon va tug'ilgan sana xarid paytida buyurtma ma'lumotlariga avtomatik kiritiladi."}
                </span>
              </div>

              <form onSubmit={handleSaveProfile}>
                <div className="gpAvatarEditorBox">
                  <div className="gpAvatarEditorRing">
                    {editAvatar ? (
                      <img src={editAvatar} alt={displayName} className="gpAvatarImg" />
                    ) : (
                      <div className="gpAvatarFallback">
                        {editName.trim() ? editName.trim().charAt(0).toUpperCase() : "G"}
                      </div>
                    )}
                  </div>

                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", justifyContent: "center" }}>
                    <label
                      id="profile-upload-real-photo-btn"
                      style={{
                        minHeight: "38px",
                        padding: "8px 15px",
                        borderRadius: "13px",
                        background: "linear-gradient(135deg, #e11d48, #be123c)",
                        color: "#ffffff",
                        fontSize: "12.5px",
                        fontWeight: 700,
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        boxShadow: "0 4px 14px rgba(225, 29, 72, 0.3)",
                      }}
                    >
                      <Camera size={15} strokeWidth={2.2} />
                      <span>
                        {isRu ? "Загрузить фото" : isEn ? "Upload photo" : "Real rasm yuklash"}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleAvatarFileChange}
                        style={{ display: "none" }}
                      />
                    </label>

                    {editAvatar && (
                      <button
                        type="button"
                        id="profile-remove-photo-btn"
                        onClick={() => {
                          setEditAvatar("");
                          setAvatarError(null);
                        }}
                        style={{
                          minHeight: "38px",
                          padding: "8px 12px",
                          borderRadius: "13px",
                          background: "var(--gp-danger-bg)",
                          border: "1px solid var(--gp-danger-border)",
                          color: "var(--gp-danger)",
                          fontSize: "12.5px",
                          fontWeight: 700,
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "5px",
                        }}
                      >
                        <Trash2 size={14} strokeWidth={2.2} />
                        <span>{isRu ? "Удалить" : isEn ? "Remove" : "O'chirish"}</span>
                      </button>
                    )}
                  </div>

                  {avatarError ? (
                    <div className="gpErrorBanner" role="alert">
                      <AlertCircle size={15} strokeWidth={2.2} />
                      <span>{avatarError}</span>
                    </div>
                  ) : (
                    <span style={{ fontSize: "11px", color: "var(--gp-text-muted)", textAlign: "center" }}>
                      {isRu
                        ? "Загрузите реальное фото из галереи или камеры (до 5 МБ)"
                        : isEn
                        ? "Upload a real photo from gallery or camera (up to 5 MB)"
                        : "Galereya yoki kameradan shaxsiy rasmingizni yuklang (5 MB gacha)"}
                    </span>
                  )}
                </div>

                <div className="gpFieldGroup">
                  <label htmlFor="profile-edit-name-input" className="gpFieldLabel">
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                      <User size={14} strokeWidth={2.2} />
                      <span>
                        {isRu ? "Имя и фамилия" : isEn ? "Full name" : "Ism va Familiya"}{" "}
                        <span style={{ color: "#e11d48" }}>*</span>
                      </span>
                    </span>
                    <span className="gpFieldHint">Malika Rahimova</span>
                  </label>
                  <input
                    type="text"
                    required
                    id="profile-edit-name-input"
                    className="gpTextInput"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    placeholder={
                      isRu
                        ? "Введите имя и фамилию"
                        : isEn
                        ? "Enter your full name"
                        : "Ism va familiyangizni kiriting"
                    }
                  />
                </div>

                <div className="gpFieldGroup">
                  <label htmlFor="profile-edit-phone-input" className="gpFieldLabel">
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                      <Phone size={14} strokeWidth={2.2} />
                      <span>{isRu ? "Телефон" : isEn ? "Phone number" : "Telefon raqam"}</span>
                    </span>
                    <span className="gpFieldHint">
                      {isRu ? "Для курьера" : isEn ? "For courier" : "Kuryer bog'lanishi uchun"}
                    </span>
                  </label>
                  <input
                    type="tel"
                    id="profile-edit-phone-input"
                    className="gpTextInput gpTabularNums"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="+998 90 123 45 67"
                  />
                </div>

                <div className="gpFieldGroup" style={{ marginBottom: "20px" }}>
                  <label htmlFor="profile-edit-dob-input" className="gpFieldLabel">
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                      <Calendar size={14} strokeWidth={2.2} />
                      <span>
                        {isRu ? "Дата рождения" : isEn ? "Date of birth" : "Tug‘ilgan sana"}
                      </span>
                    </span>
                    <span className="gpFieldHint">
                      {isRu ? "Для подарка" : isEn ? "Birthday perk" : "Bayram sovg'asi uchun"}
                    </span>
                  </label>
                  <input
                    type="date"
                    id="profile-edit-dob-input"
                    className="gpTextInput gpTabularNums"
                    value={editBirthDate}
                    onChange={(e) => setEditBirthDate(e.target.value)}
                  />
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  <button
                    type="submit"
                    id="profile-save-changes-btn"
                    className="gpPrimaryBtn"
                    disabled={savingProfile}
                  >
                    <Check size={17} strokeWidth={2.5} />
                    <span>
                      {savingProfile
                        ? isRu
                          ? "Сохранение..."
                          : isEn
                          ? "Saving..."
                          : "Saqlanmoqda..."
                        : isRu
                        ? "Сохранить изменения"
                        : isEn
                        ? "Save changes"
                        : "O'zgarishlarni saqlash"}
                    </span>
                  </button>

                  <button
                    type="button"
                    id="profile-cancel-edit-btn"
                    className="gpSecondaryBtn"
                    onClick={() => setIsEditModalOpen(false)}
                  >
                    {isRu ? "Отмена" : isEn ? "Cancel" : "Bekor qilish"}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* MODAL 2: WALLET & CASHBACK BREAKDOWN */}
      {isWalletModalOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="guliProfileModalOverlay"
            role="dialog"
            aria-modal="true"
            aria-labelledby="profile-wallet-modal-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsWalletModalOpen(false);
            }}
          >
            <div className="gpModalCard" style={{ maxWidth: "410px", textAlign: "center" }}>
              <div
                style={{
                  width: "54px",
                  height: "54px",
                  borderRadius: "18px",
                  margin: "0 auto 10px",
                  background: "var(--gp-icon-well-bg)",
                  color: "var(--gp-accent)",
                  border: "1px solid var(--gp-border)",
                  display: "grid",
                  placeItems: "center",
                }}
              >
                <Wallet size={26} strokeWidth={2} />
              </div>

              <h3
                id="profile-wallet-modal-title"
                style={{ fontSize: "19px", fontWeight: 800, margin: "0 0 6px" }}
              >
                {isRu ? "Кэшбэк-кошелек GULI" : isEn ? "GULI Cashback Wallet" : "GULI Keshbek Hamyoni"}
              </h3>

              <div
                className="gpTabularNums"
                style={{
                  fontSize: "27px",
                  fontWeight: 850,
                  color: "var(--gp-accent)",
                  margin: "8px 0 16px",
                }}
              >
                {formatPrice(metrics.cashbackBalance)}
              </div>

              <div className="gpWalletBreakdown gpTabularNums">
                <div className="gpWalletRow">
                  <span style={{ color: "var(--gp-text-muted)" }}>{t("verified_purchases")}</span>
                  <b>{formatPrice(metrics.realTotalSpent)}</b>
                </div>
                <div className="gpWalletRow">
                  <span style={{ color: "var(--gp-text-muted)" }}>
                    {isRu ? "Начислено (2%):" : isEn ? "Earned (2%):" : "2% Keshbek darajasi:"}
                  </span>
                  <b style={{ color: "var(--success-badge-color, #16a34a)" }}>
                    +{formatPrice(metrics.realCashbackEarned)}
                  </b>
                </div>
                <div className="gpWalletRow">
                  <span style={{ color: "var(--gp-text-muted)" }}>
                    {isRu ? "Использовано:" : isEn ? "Used:" : "Avval ishlatilgan:"}
                  </span>
                  <b style={{ color: "var(--gp-danger)" }}>-{formatPrice(metrics.usedCashback)}</b>
                </div>
                <div className="gpWalletRow gpWalletTotalRow">
                  <b>{isRu ? "Доступно:" : isEn ? "Available balance:" : "Mavjud balans:"}</b>
                  <b style={{ color: "var(--gp-accent)" }}>{formatPrice(metrics.cashbackBalance)}</b>
                </div>
              </div>

              <p
                style={{
                  fontSize: "12.5px",
                  color: "var(--gp-text-muted)",
                  lineHeight: 1.5,
                  margin: "0 0 18px",
                }}
              >
                {isRu
                  ? "С каждой покупки начисляется 2% кэшбэка, который можно списать при оформлении следующего заказа."
                  : isEn
                  ? "Every purchase earns 2% guaranteed cashback that can be applied toward future orders."
                  : "Har bir xaridingizdan 2% kafolatlangan keshbek hisoblanadi. Buyurtma rasmiylashtirishda ushbu summani to‘lovdan chegirishingiz mumkin."}
              </p>

              <button
                type="button"
                className="gpSecondaryBtn"
                onClick={() => setIsWalletModalOpen(false)}
              >
                {t("modal_understood")}
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* MODAL 3: LOGOUT CONFIRMATION */}
      {isLogoutConfirmOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="guliProfileModalOverlay"
            role="dialog"
            aria-modal="true"
            aria-labelledby="profile-logout-modal-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsLogoutConfirmOpen(false);
            }}
          >
            <div className="gpModalCard" style={{ maxWidth: "355px", textAlign: "center" }}>
              <div
                style={{
                  width: "52px",
                  height: "52px",
                  borderRadius: "50%",
                  background: "var(--gp-danger-bg)",
                  border: "1px solid var(--gp-danger-border)",
                  color: "var(--gp-danger)",
                  display: "grid",
                  placeItems: "center",
                  margin: "0 auto 14px",
                }}
              >
                <LogOut size={22} strokeWidth={2.2} />
              </div>

              <h3
                id="profile-logout-modal-title"
                style={{ fontSize: "18px", fontWeight: 800, margin: "0 0 8px" }}
              >
                {isRu ? "Выход из аккаунта" : isEn ? "Sign out" : "Tizimdan chiqish"}
              </h3>
              <p
                style={{
                  fontSize: "13px",
                  color: "var(--gp-text-muted)",
                  lineHeight: 1.5,
                  margin: "0 0 20px",
                }}
              >
                {isRu
                  ? "Вы действительно хотите выйти из аккаунта GULI? История заказов и кэшбэк сохранятся."
                  : isEn
                  ? "Are you sure you want to sign out? Your order history and cashback balance will remain saved."
                  : "Haqiqatan ham GULI hisobingizdan chiqmoqchimisiz? Barcha xaridlar tarixi va keshbek balansingiz saqlanib qoladi."}
              </p>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                <button
                  type="button"
                  className="gpSecondaryBtn"
                  onClick={() => setIsLogoutConfirmOpen(false)}
                >
                  {isRu ? "Отмена" : isEn ? "Cancel" : "Bekor qilish"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsLogoutConfirmOpen(false);
                    setIsProfileSettingsPageOpen(false);
                    onLogout();
                  }}
                  style={{
                    minHeight: "44px",
                    borderRadius: "14px",
                    border: "none",
                    backgroundColor: "#ef4444",
                    color: "#ffffff",
                    fontSize: "13.5px",
                    fontWeight: 700,
                    cursor: "pointer",
                    boxShadow: "0 4px 14px rgba(239, 68, 68, 0.36)",
                  }}
                >
                  {isRu ? "Выйти" : isEn ? "Sign out" : "Ha, chiqish"}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* MODAL 4: EXPANDED PROMO BENEFITS MODAL */}
      {activePromoModal &&
        promoData[activePromoModal] &&
        typeof document !== "undefined" &&
        (() => {
          const currentModal = promoData[activePromoModal];
          return createPortal(
            <div
              className="guli-promo-modal-backdrop"
              role="dialog"
              aria-modal="true"
              style={{
                position: "fixed",
                inset: 0,
                zIndex: 99999999,
                backgroundColor: "rgba(0, 0, 0, 0.78)",
                backdropFilter: "blur(10px)",
                WebkitBackdropFilter: "blur(10px)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "16px",
                overflowY: "auto",
              }}
              onClick={() => setActivePromoModal(null)}
            >
              <div
                className="guli-promo-modal-card"
                style={{
                  position: "relative",
                  width: "100%",
                  maxWidth: "460px",
                  borderRadius: "26px",
                  overflow: "hidden",
                  border: `1.5px solid ${currentModal.badgeBorder}`,
                  boxShadow: `0 24px 60px -10px rgba(0, 0, 0, 0.85), 0 0 32px ${currentModal.glowColor}`,
                  color: "#ffffff",
                  maxHeight: "90dvh",
                  display: "flex",
                  flexDirection: "column",
                }}
                onClick={(e) => e.stopPropagation()}
              >
                <div
                  className={currentModal.bgClass}
                  style={{
                    position: "absolute",
                    inset: 0,
                    width: "100%",
                    height: "100%",
                    transform: "scale(1.08)",
                    filter: "brightness(0.72) contrast(1.15)",
                    pointerEvents: "none",
                  }}
                />
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    background:
                      "linear-gradient(180deg, rgba(15, 23, 42, 0.72) 0%, rgba(10, 15, 29, 0.94) 40%, rgba(6, 9, 18, 0.98) 100%)",
                    pointerEvents: "none",
                  }}
                />

                <button
                  type="button"
                  onClick={() => setActivePromoModal(null)}
                  style={{
                    position: "absolute",
                    top: "14px",
                    right: "14px",
                    zIndex: 10,
                    width: "40px",
                    height: "40px",
                    borderRadius: "50%",
                    backgroundColor: "rgba(255, 255, 255, 0.16)",
                    border: "1px solid rgba(255, 255, 255, 0.25)",
                    color: "#ffffff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                  }}
                  aria-label={t("close")}
                >
                  <X size={18} strokeWidth={2.2} />
                </button>

                <div
                  style={{
                    position: "relative",
                    zIndex: 1,
                    padding: "24px 20px 20px",
                    overflowY: "auto",
                    display: "flex",
                    flexDirection: "column",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "14px" }}>
                    <div
                      style={{
                        width: "42px",
                        height: "42px",
                        borderRadius: "14px",
                        backgroundColor: "rgba(255, 255, 255, 0.14)",
                        border: `1px solid ${currentModal.badgeBorder}`,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        boxShadow: `0 4px 14px ${currentModal.glowColor}`,
                        flexShrink: 0,
                      }}
                    >
                      {React.createElement(currentModal.icon, { size: 26 })}
                    </div>
                    <span
                      style={{
                        display: "inline-block",
                        fontSize: "11px",
                        fontWeight: 800,
                        letterSpacing: "0.5px",
                        textTransform: "uppercase",
                        color: currentModal.badgeColor,
                        backgroundColor: currentModal.badgeBg,
                        border: `1px solid ${currentModal.badgeBorder}`,
                        padding: "3px 10px",
                        borderRadius: "20px",
                      }}
                    >
                      {currentModal.badge}
                    </span>
                  </div>

                  <h3 style={{ fontSize: "20px", fontWeight: 800, lineHeight: 1.3, margin: "0 0 8px", color: "#ffffff" }}>
                    {currentModal.title}
                  </h3>
                  <p style={{ fontSize: "13px", lineHeight: 1.5, color: "rgba(255, 255, 255, 0.88)", margin: "0 0 14px" }}>
                    {currentModal.subtitle}
                  </p>

                  <div
                    style={{
                      backgroundColor: "rgba(255, 255, 255, 0.08)",
                      border: `1px solid ${currentModal.badgeBorder}`,
                      borderRadius: "14px",
                      padding: "10px 14px",
                      marginBottom: "16px",
                      fontSize: "12.5px",
                      fontWeight: 700,
                      color: currentModal.badgeColor,
                      lineHeight: 1.4,
                    }}
                  >
                    {currentModal.urgencyText}
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "22px" }}>
                    {currentModal.benefits.map((benefit, idx) => (
                      <div
                        key={idx}
                        style={{
                          display: "flex",
                          alignItems: "flex-start",
                          gap: "12px",
                          backgroundColor: "rgba(255, 255, 255, 0.05)",
                          border: "1px solid rgba(255, 255, 255, 0.1)",
                          padding: "10px 12px",
                          borderRadius: "14px",
                        }}
                      >
                        <span style={{ fontSize: "18px", lineHeight: 1.2, flexShrink: 0 }}>
                          {benefit.emoji}
                        </span>
                        <div>
                          <div style={{ fontSize: "13px", fontWeight: 700, color: "#ffffff", marginBottom: "2px" }}>
                            {benefit.title}
                          </div>
                          <div style={{ fontSize: "11.5px", color: "rgba(255, 255, 255, 0.78)", lineHeight: 1.45 }}>
                            {benefit.desc}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setActivePromoModal(null);
                      onOpenAuth?.("signup");
                    }}
                    className="gpPrimaryBtn"
                    style={{
                      padding: "14px 18px",
                      flexDirection: "column",
                      gap: "2px",
                    }}
                  >
                    <span>{currentModal.ctaText} →</span>
                    <span style={{ fontSize: "11px", fontWeight: 500, color: "rgba(255, 255, 255, 0.88)" }}>
                      {currentModal.ctaSubtext}
                    </span>
                  </button>

                  <div style={{ textAlign: "center", marginTop: "12px" }}>
                    <button
                      type="button"
                      onClick={() => {
                        setActivePromoModal(null);
                        onOpenAuth?.("signin");
                      }}
                      style={{
                        background: "none",
                        border: "none",
                        color: "rgba(255, 255, 255, 0.78)",
                        fontSize: "12px",
                        cursor: "pointer",
                        textDecoration: "underline",
                        padding: "6px 10px",
                      }}
                    >
                      {isRu
                        ? "Уже есть аккаунт? Войти в систему"
                        : isEn
                        ? "Already have an account? Sign in"
                        : "Allaqachon hisobingiz bormi? Tizimga kirish"}
                    </button>
                  </div>
                </div>
              </div>
            </div>,
            document.body
          );
        })()}
    </main>
  );
};