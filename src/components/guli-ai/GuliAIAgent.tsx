import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import {
  ArrowUpRight,
  Bot,
  Check,
  ChevronRight,
  MessageCircle,
  PackageCheck,
  Search,
  Send,
  ShoppingBag,
  Sparkles,
  X,
} from "lucide-react";
import "./GuliAIAgent.css";

type GuliAIPage = "home" | "catalog" | "cart" | "orders" | "profile" | "reels" | "product" | "checkout" | "chat" | string;
type Language = "uz" | "ru" | "en";
type ChatMessage = { id: number; role: "assistant" | "user"; text: string };

type Props = {
  currentPage: GuliAIPage;
  cartCount: number;
  selectedProductName?: string;
  language?: Language;
  visible?: boolean;
  onNavigate: (page: "home" | "catalog" | "cart" | "orders" | "profile" | "reels") => void;
  onSearch: (query: string) => void;
};

const copy = {
  uz: {
    status: "Sizga yordam berishga tayyor",
    demo: "Prototip",
    greeting: "Assalomu alaykum! Men Guli AI. GULII MARKET bo‘ylab mahsulot topish, savat va buyurtmalarni ko‘rishda yordam beraman.",
    placeholder: "Guli AI'ga yozing…",
    disclaimer: "Hozircha demo rejim: javoblar lokal. AI agent va buyurtma amallari keyingi bosqichda ulanadi.",
    suggestions: ["Mahsulot topish", "Savatimni ko‘rish", "Buyurtmalarim", "Katalog"],
    catalog: "Katalogni ochdim. Qidiruvdan kerakli mahsulotni topishingiz mumkin.",
    cart: "Savatingizni ochdim. Tanlangan mahsulotlarni shu yerda ko‘rasiz.",
    orders: "Buyurtmalaringiz bo‘limini ochdim.",
    profile: "Profil bo‘limini ochdim.",
    reels: "Reels bo‘limini ochdim.",
    home: "Asosiy sahifaga qaytdik.",
    product: "Siz hozir {name} mahsuloti sahifasidasiz. O‘lcham, rang va mavjud ma’lumotlarni shu yerdan ko‘rishingiz mumkin.",
    pageHome: "Bu asosiy sahifa. Bu yerda bannerlar, kolleksiyalar va saralangan mahsulotlar joylashgan.",
    pageCatalog: "Bu katalog. Kategoriyalar bo‘yicha tanlashingiz yoki mahsulot nomini qidirishingiz mumkin.",
    pageCart: "Bu savat. Xarid qilishdan oldin mahsulotlar va miqdorlarni tekshiring.",
    pageOrders: "Bu buyurtmalar bo‘limi. Buyurtma holatini shu yerdan kuzatishingiz mumkin.",
    pageProfile: "Bu profilingiz. Shaxsiy ma’lumotlar va sozlamalar shu yerda.",
    generic: "Bu savolga aniq javob berish uchun Guli AI'ning AI xizmati va mahsulot ma’lumotlari bilan integratsiyasi kerak bo‘ladi. Hozirgi versiya — ishlaydigan interfeys prototipi.",
    open: "Guli AI'ni ochish",
    close: "Guli AI'ni yopish",
    online: "Mahalliy yordamchi",
    action: "Bo‘limni ochish",
  },
  ru: {
    status: "Готова помочь",
    demo: "Прототип",
    greeting: "Здравствуйте! Я Guli AI. Помогу найти товары, открыть корзину и посмотреть ваши заказы в GULII MARKET.",
    placeholder: "Напишите Guli AI…",
    disclaimer: "Демо-режим: ответы локальные. AI-агент и действия с заказами подключим на следующем этапе.",
    suggestions: ["Найти товар", "Моя корзина", "Мои заказы", "Каталог"],
    catalog: "Открыла каталог. Найдите нужный товар через поиск.",
    cart: "Открыла корзину. Здесь отображаются выбранные товары.",
    orders: "Открыла раздел заказов.",
    profile: "Открыла профиль.",
    reels: "Открыла раздел Reels.",
    home: "Вернулись на главную страницу.",
    product: "Вы на странице товара «{name}». Здесь можно посмотреть размер, цвет и описание.",
    pageHome: "Это главная страница с баннерами, коллекциями и избранными товарами.",
    pageCatalog: "Это каталог. Выбирайте категорию или ищите товар по названию.",
    pageCart: "Это корзина. Проверьте товары и количество перед покупкой.",
    pageOrders: "Здесь можно отслеживать статус заказов.",
    pageProfile: "Здесь находятся ваш профиль и настройки.",
    generic: "Для точного ответа нужно подключить AI-сервис Guli AI и данные каталога. Сейчас это рабочий UI-прототип.",
    open: "Открыть Guli AI",
    close: "Закрыть Guli AI",
    online: "Локальный помощник",
    action: "Открыть раздел",
  },
  en: {
    status: "Ready to help",
    demo: "Prototype",
    greeting: "Hello! I'm Guli AI. I can help you find products, open your cart and view orders in GULII MARKET.",
    placeholder: "Message Guli AI…",
    disclaimer: "Demo mode: replies are local. The AI agent and order actions will be connected in a later phase.",
    suggestions: ["Find a product", "My cart", "My orders", "Catalog"],
    catalog: "I've opened the catalog. Use search to find a product.",
    cart: "I've opened your cart. Your selected products are shown there.",
    orders: "I've opened your orders.",
    profile: "I've opened your profile.",
    reels: "I've opened Reels.",
    home: "You're back on the home page.",
    product: "You're viewing {name}. You can check its size, color and details here.",
    pageHome: "This is the home page with banners, collections and featured products.",
    pageCatalog: "This is the catalog. Choose a category or search by product name.",
    pageCart: "This is your cart. Review items and quantities before checkout.",
    pageOrders: "You can track your order status here.",
    pageProfile: "Your profile and settings are here.",
    generic: "A precise answer requires connecting the Guli AI service and catalog data. This version is a functional UI prototype.",
    open: "Open Guli AI",
    close: "Close Guli AI",
    online: "Local assistant",
    action: "Open section",
  },
} as const;

export function GuliAIAgent({
  currentPage,
  cartCount,
  selectedProductName,
  language = "uz",
  visible = true,
  onNavigate,
  onSearch,
}: Props) {
  const t = copy[language] || copy.uz;
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const listRef = useRef<HTMLDivElement | null>(null);
  const nextId = useRef(1);

  const pageDescription = useMemo(() => {
    if (currentPage === "product" && selectedProductName) return t.product.replace("{name}", selectedProductName);
    if (currentPage === "catalog") return t.pageCatalog;
    if (currentPage === "cart") return t.pageCart;
    if (currentPage === "orders") return t.pageOrders;
    if (currentPage === "profile") return t.pageProfile;
    return t.pageHome;
  }, [currentPage, selectedProductName, t]);

  useEffect(() => {
    if (!open) return;
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, open]);

  useEffect(() => {
    if (!open || messages.length) return;
    setMessages([{ id: nextId.current++, role: "assistant", text: t.greeting }]);
  }, [open, messages.length, t.greeting]);

  if (!visible || (typeof window !== "undefined" && window.location.pathname.replace(/\/$/, "").endsWith("/admin"))) return null;

  const addAssistant = (text: string) => {
    setMessages((current) => [...current, { id: nextId.current++, role: "assistant", text }]);
  };

  const runIntent = (raw: string) => {
    const value = raw.trim().toLocaleLowerCase();
    if (!value) return;
    if (/(savat|корзин|cart)/i.test(value)) {
      onNavigate("cart");
      addAssistant(t.cart);
      return;
    }
    if (/(buyurtma|заказ|order)/i.test(value)) {
      onNavigate("orders");
      addAssistant(t.orders);
      return;
    }
    if (/(reels|рилс|video)/i.test(value)) {
      onNavigate("reels");
      addAssistant(t.reels);
      return;
    }
    if (/(profil|профил|profile)/i.test(value)) {
      onNavigate("profile");
      addAssistant(t.profile);
      return;
    }
    if (/(asosiy|главн|home)/i.test(value)) {
      onNavigate("home");
      addAssistant(t.home);
      return;
    }
    if (/(katalog|каталог|mahsulot|товар|product)/i.test(value) && !/(top|найти|qidir|поиск|izla|search)/i.test(value)) {
      onNavigate("catalog");
      addAssistant(t.catalog);
      return;
    }
    if (/(qayer|bu sahifa|что это|какая страница|this page|where am i)/i.test(value)) {
      addAssistant(pageDescription);
      return;
    }
    if (/(top|найти|qidir|поиск|izla|search)/i.test(value)) {
      const query = raw.replace(/(mahsulot|товар|product|topib ber|найди|qidirib ber|search for|find)/gi, "").trim();
      onSearch(query);
      onNavigate("catalog");
      addAssistant(t.catalog);
      return;
    }
    addAssistant(t.generic);
  };

  const send = (event?: FormEvent) => {
    event?.preventDefault();
    const text = input.trim();
    if (!text) return;
    setMessages((current) => [...current, { id: nextId.current++, role: "user", text }]);
    setInput("");
    window.setTimeout(() => runIntent(text), 120);
  };

  const quickAction = (label: string, action: "catalog" | "cart" | "orders") => {
    setMessages((current) => [...current, { id: nextId.current++, role: "user", text: label }]);
    if (action === "catalog") { onNavigate("catalog"); addAssistant(t.catalog); }
    if (action === "cart") { onNavigate("cart"); addAssistant(t.cart); }
    if (action === "orders") { onNavigate("orders"); addAssistant(t.orders); }
  };

  const panel = (
    <div className="guli-ai-root" data-open={open ? "true" : "false"}>
      {open ? (
        <section className="guli-ai-panel" role="dialog" aria-label="Guli AI yordamchi">
          <header className="guli-ai-header">
            <div className="guli-ai-avatar guli-ai-avatar--small" aria-hidden="true"><span>G</span><i>✦</i></div>
            <div className="guli-ai-heading">
              <strong>Guli AI</strong>
              <span><i />{t.status}</span>
            </div>
            <span className="guli-ai-demo">{t.demo}</span>
            <button className="guli-ai-icon-btn" type="button" onClick={() => setOpen(false)} aria-label={t.close}><X size={19} /></button>
          </header>

          <div className="guli-ai-context">
            <Sparkles size={14} />
            <span>{pageDescription}</span>
          </div>

          <div className="guli-ai-messages" ref={listRef} aria-live="polite">
            {messages.map((message) => (
              <div className={`guli-ai-message guli-ai-message--${message.role}`} key={message.id}>
                {message.role === "assistant" ? <span className="guli-ai-message-mark">G</span> : null}
                <p>{message.text}</p>
              </div>
            ))}
            {messages.length === 1 ? (
              <div className="guli-ai-quick-actions">
                <button type="button" onClick={() => quickAction(t.suggestions[3], "catalog")}><Search size={14} />{t.suggestions[3]}</button>
                <button type="button" onClick={() => quickAction(t.suggestions[1], "cart")}><ShoppingBag size={14} />{t.suggestions[1]}{cartCount > 0 ? <b>{cartCount}</b> : null}</button>
                <button type="button" onClick={() => quickAction(t.suggestions[2], "orders")}><PackageCheck size={14} />{t.suggestions[2]}</button>
              </div>
            ) : null}
          </div>

          <div className="guli-ai-disclaimer">{t.disclaimer}</div>
          <form className="guli-ai-composer" onSubmit={send}>
            <input value={input} onChange={(event) => setInput(event.target.value)} placeholder={t.placeholder} aria-label={t.placeholder} />
            <button type="submit" disabled={!input.trim()} aria-label="Send message"><Send size={17} /></button>
          </form>
        </section>
      ) : null}

      <button
        className="guli-ai-launcher"
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={open ? t.close : t.open}
        aria-expanded={open}
      >
        {open ? <X size={23} /> : (
          <>
            <span className="guli-ai-launcher-face">G</span>
            <span className="guli-ai-launcher-spark">✦</span>
            <span className="guli-ai-launcher-pulse" />
          </>
        )}
      </button>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(panel, document.body) : null;
}
