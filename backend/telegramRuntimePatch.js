// Telegram runtime integration loaded BEFORE backend/index.js.
// Keeps Telegram launch/notification behavior in one place.
const express = require("express");
const crypto = require("crypto");
const { createClient } = require("@supabase/supabase-js");

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || "";
const SUPABASE_URL = process.env.SUPABASE_URL || "";
const SUPABASE_SECRET_KEY = process.env.SUPABASE_SECRET_KEY || "";
const supabase = SUPABASE_URL && SUPABASE_SECRET_KEY ? createClient(SUPABASE_URL, SUPABASE_SECRET_KEY) : null;
// Resolve the helper lazily: telegramAdminBotProduction is preloaded later
// in the canonical startup chain and its admin/auth dependencies must keep
// their established initialization order.
function customerOrderTelegram() {
  return require("./telegramAdminBotProduction");
}
const WEB_APP_URL = (process.env.MINI_APP_URL || "https://gulii.uz").trim();
const STORE_TEXT = "🛍 Do‘konni ochish";
const PAYMENT_LABELS = { pending: "To‘lov kutilmoqda", receipt_uploaded: "Chek yuborildi — admin tekshiradi", verified: "To‘lov tasdiqlandi ✓", rejected: "Chek rad etildi — qayta yuboring" };
const AUTH_KEY = String(process.env.AUTH_JWT_SECRET || "").trim();
const authHash = (value) => { if (AUTH_KEY.length < 32) throw new Error("AUTH_JWT_SECRET must be configured"); return crypto.createHmac("sha256", AUTH_KEY).update(String(value)).digest("hex"); };
const normalizePhone = (value) => { let v = String(value || "").trim().replace(/[^\d+]/g, ""); if (v.startsWith("00")) v = "+" + v.slice(2); if (!v.startsWith("+")) v = "+" + v; return v; };
const validPhone = (v) => /^\+[1-9]\d{7,14}$/.test(v);
async function sendOrderMedia(telegramId, order) {
  const urls = [];
  for (const item of Array.isArray(order?.items) ? order.items : []) {
    const p = item?.product || item?.product_data || item?.productDetails || {};
    const candidates = [
      item?.image, item?.image_url, item?.photo,
      p?.image, p?.image_url,
      ...(Array.isArray(p?.images) ? p.images : []),
      ...(Array.isArray(item?.images) ? item.images : []),
    ];
    const url = candidates.map(x => String(x || "").trim()).find(x => /^https?:\/\//i.test(x));
    if (url && !urls.includes(url)) urls.push(url);
  }
  const media = urls.slice(0, 10).map((url, i) => ({
    type: "photo",
    media: url,
    ...(i === 0 ? { caption: `📦 <b>Guli Market — Buyurtma № ${String(order?.order_number || "—")}</b>` } : {}),
  }));
  if (!media.length) return null;
  try {
    return await telegramApi("sendMediaGroup", { chat_id: telegramId, media });
  } catch (e) {
    console.warn("[Telegram customer media] product images failed:", e?.message || e);
    return null;
  }
}

async function telegramApi(method, body) { if (!TELEGRAM_BOT_TOKEN) throw new Error("TELEGRAM_BOT_TOKEN sozlanmagan"); const response = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); const result = await response.json(); if (!result.ok) throw new Error(result.description || `Telegram ${method} xatosi`); return result.result; }
function storeMenuKeyboard() { return { remove_keyboard: true }; }
function authContactKeyboard() { return { keyboard: [[{ text: "📱 Telefon raqamimni yuborish", request_contact: true }]], resize_keyboard: true, one_time_keyboard: true }; }
async function persistVerifiedCustomerPhone(telegramId, phone, message) {
  if (!supabase) throw new Error("Supabase sozlanmagan");
  const now = new Date().toISOString();
  const profile = message?.from || {};
  const { error: telegramUserError } = await supabase.from("telegram_users").upsert({
    telegram_id: telegramId, username: profile.username || null,
    first_name: profile.first_name || null, last_name: profile.last_name || null,
    telegram_phone: phone, updated_at: now,
  }, { onConflict: "telegram_id" });
  if (telegramUserError) throw telegramUserError;
  const { error: customerError } = await supabase.from("customers")
    .update({ phone, updated_at: now }).eq("telegram_id", telegramId);
  if (customerError) throw customerError;
  const { error: canonicalUserError } = await supabase.from("users")
    .update({ phone_number: phone, updated_at: now }).eq("telegram_id", telegramId);
  if (canonicalUserError) throw canonicalUserError;
}
function orderText(order) { const items = Array.isArray(order?.items) ? order.items : []; const lines = items.slice(0, 15).map((item) => { const product = item?.product || item || {}; const code = product.product_code || item?.product_code || ""; const name = product.name || product.title || "Mahsulot"; const qty = Number(item?.quantity || item?.qty || 1); return `• ${name}${code ? ` [${code}]` : ""} × ${qty}`; }); const paymentStatus = PAYMENT_LABELS[String(order?.payment_status || "pending")] || "To‘lov kutilmoqda"; return ["🛍 <b>Guli Market — BUYURTMA</b>",`№ <b>${String(order?.order_number || "—")}</b>`,"","<b>Sotib olingan mahsulotlar:</b>",lines.join("\n") || "• Mahsulot ma’lumoti mavjud emas","",`💰 <b>Jami:</b> ${Math.round(Number(order?.total || 0)).toLocaleString("uz-UZ")} so‘m`,`📌 <b>Hozirgi status:</b> ${String(order?.status || "Qabul qilindi")}`,`💳 <b>To‘lov:</b> ${paymentStatus}`,"","Status o‘zgarsa, ushbu xabar avtomatik yangilanadi."].join("\n"); }
async function findOrder(order) { if (!supabase || !order?.order_number) return order; try { const { data } = await supabase.from("orders").select("*").eq("order_number", String(order.order_number)).maybeSingle(); return data || order; } catch { return order; } }
async function sendOrEditOrder(order) {
  if (!order) return;
  const fullOrder = await findOrder(order);
  const telegramId = Number(fullOrder?.telegram_id || 0);
  if (!telegramId || !fullOrder?.order_number) return;
  const text = orderText(fullOrder);
  const existingId = Number(fullOrder?.telegram_status_message_id || 0) || 0;
  if (existingId) {
    try { await telegramApi("editMessageText", { chat_id: telegramId, message_id: existingId, text, parse_mode: "HTML", disable_web_page_preview: true }); return; }
    catch (err) { if (/message is not modified/i.test(err.message)) return; console.warn("[Telegram customer bot] In-place edit failed, keeping single message:", err.message); return; }
  }
  try {
    // Product media is sent separately; the persistent status message below
    // remains the single message that is edited when status changes.
    await sendOrderMedia(telegramId, fullOrder);
    const sent = await telegramApi("sendMessage", { chat_id: telegramId, text, parse_mode: "HTML", disable_web_page_preview: true });
    const messageId = Number(sent?.message_id || 0);
    if (messageId && supabase) await supabase.from("orders").update({ telegram_status_message_id: messageId }).eq("order_number", String(fullOrder.order_number));
  }
  catch (error) { console.warn("Telegram order notification failed:", error.message); }
}
async function configureTelegram() { if (!TELEGRAM_BOT_TOKEN) return console.warn("[Telegram] TELEGRAM_BOT_TOKEN sozlanmagan"); try { await telegramApi("setMyCommands", { commands: [{ command: "start", description: "Guli Market do‘konini ochish" }, { command: "shop", description: "Onlayn do‘konni ochish" }] }); await telegramApi("setChatMenuButton", { menu_button: { type: "web_app", text: STORE_TEXT, web_app: { url: WEB_APP_URL } } }); const webhookBase = process.env.RENDER_EXTERNAL_URL || "https://guli-lingerie-api.onrender.com"; await telegramApi("setWebhook", { url: `${webhookBase}/api/telegram/webhook`, allowed_updates: ["message", "edited_message", "channel_post", "edited_channel_post", "callback_query", "my_chat_member", "chat_member"] }); console.log(`[Telegram] menu + commands + webhook configured: ${WEB_APP_URL}`); } catch (error) { console.error("[Telegram] configuration failed:", error.message); } }
function wrapRoute(method, path, after) { const original = express.application[method]; express.application[method] = function patchedRoute(routePath, ...handlers) { if (routePath === path && handlers.length) { const index = handlers.length - 1; const handler = handlers[index]; handlers[index] = async function telegramWrappedHandler(req, res, next) { let payload = null; const originalJson = res.json.bind(res); res.json = (body) => { payload = body; return originalJson(body); }; try { return await handler(req, res, next); } finally { try { await after(req, payload); } catch (error) { console.warn(`[Telegram] ${path} notification failed:`, error.message); } } }; } return original.call(this, routePath, ...handlers); }; }
async function resolveCustomerOrder(candidate, identifier) {
  if (!supabase) return candidate && typeof candidate === "object" ? candidate : null;
  const order = candidate && typeof candidate === "object" ? candidate : {};
  const orderNumber = String(order.order_number || (String(identifier || "").startsWith("GULI-") ? identifier : "") || "").trim();
  const id = String(order.id || (!orderNumber ? identifier || "" : "")).trim();
  try {
    if (id) {
      const byId = await supabase.from("orders").select("*").eq("id", id).maybeSingle();
      if (byId.data) return byId.data;
    }
    if (orderNumber) {
      const byNumber = await supabase.from("orders").select("*").eq("order_number", orderNumber).maybeSingle();
      if (byNumber.data) return byNumber.data;
    }
  } catch (error) {
    console.warn("[Telegram] customer order lookup failed:", error.message);
  }
  return order;
}
async function canonicalCustomerOrderCreate(_req, payload) {
  if (!payload?.success || !payload?.data) return;
  const candidate = Array.isArray(payload.data) ? payload.data[0] : payload.data;
  const order = await resolveCustomerOrder(candidate, candidate?.order_number || candidate?.id);
  if (order?.telegram_id) await customerOrderTelegram().ensureCustomerStatusMessage(order);
}
async function canonicalCustomerOrderUpdate(req, payload) {
  if (!payload?.success) return;
  const candidate = Array.isArray(payload?.data) ? payload.data[0] : payload?.data;
  const order = await resolveCustomerOrder(candidate, req.params?.id || candidate?.order_number || candidate?.id);
  if (!order?.telegram_id) return;
  const service=customerOrderTelegram();
  await service.updateCustomer(order);
  await service.notifyCustomerStatusChanged(order);
}
async function canonicalCustomerReceiptUpdate(req, payload) {
  if (!payload?.success) return;
  const order = await resolveCustomerOrder(null, req.params?.orderNumber || req.params?.id);
  if (order?.telegram_id) await customerOrderTelegram().updateCustomer(order);
}
function wrapWebhook() {
  const original = express.application.post;
  express.application.post = function patchedPost(routePath, ...handlers) {
    if (routePath === "/api/telegram/webhook" && handlers.length) {
      const index = handlers.length - 1;
      const handler = handlers[index];
      handlers[index] = async function telegramWebhookHandler(req, res, next) {
        const message = req.body?.message;
        const chatId = Number(message?.chat?.id || 0);
        const text = String(message?.text || "").trim();
        const contact = message?.contact;
        const fromId = Number(message?.from?.id || chatId || 0);
        try {
          // Browser authentication deep-link. Telegram sends /start auth_<UUID>.
          const authStart = text.match(/^\/start(?:@\w+)?\s+auth_([0-9a-f-]{36})$/i);
          if (chatId && authStart && supabase) {
            const sessionId = authStart[1];
            const { data: session } = await supabase.from("auth_sessions").select("session_id,expires_at,is_verified,exchange_ticket_used").eq("session_id", sessionId).maybeSingle();
            if (!session || session.is_verified || session.exchange_ticket_used || new Date(session.expires_at).getTime() < Date.now()) {
              await telegramApi("sendMessage", { chat_id: chatId, text: "❌ Bu autentifikatsiya havolasi yaroqsiz yoki muddati tugagan. Brauzerdan yangi login sessiyasi boshlang.", reply_markup: storeMenuKeyboard() });
              return res.sendStatus(200);
            }
            await supabase.from("auth_sessions").update({ telegram_id: fromId }).eq("session_id", sessionId).eq("is_verified", false).eq("exchange_ticket_used", false);
            await telegramApi("sendMessage", { chat_id: chatId, text: "🔐 <b>Guli Market autentifikatsiyasi</b>\n\nDavom etish uchun faqat o‘zingizning Telegram telefon raqamingizni yuboring.", parse_mode: "HTML", reply_markup: authContactKeyboard() });
            return res.sendStatus(200);
          }

          if (chatId && /^\/start(?:@\w+)?/i.test(text)) {
            // A normal private-chat /start is a verified Telegram registration
            // event. The auth_<uuid> deep-link was handled above and remains
            // on its separate phone-verification flow.
            if (message?.chat?.type === "private" && fromId > 0 && fromId === chatId) {
              let result;
              try {
                const syncProfile = globalThis.__GULI_SYNC_TELEGRAM_PROFILE_FROM_BOT__;
                if (typeof syncProfile !== "function") throw new Error("Canonical Telegram profile sync runtime is not loaded");
                result = await syncProfile({
                  id: fromId,
                  username: message?.from?.username || null,
                  first_name: message?.from?.first_name || null,
                  last_name: message?.from?.last_name || null,
                });
              } catch (registrationError) {
                console.error("[Telegram /start] customer registration failed:", registrationError.message);
                await telegramApi("sendMessage", { chat_id: chatId, text: "⚠️ Ro‘yxatdan o‘tishda vaqtinchalik xatolik yuz berdi. Iltimos, birozdan so‘ng /start buyrug‘ini qayta yuboring.", reply_markup: authContactKeyboard() }).catch((sendError) => {
                  console.error("[Telegram /start] registration error message failed:", sendError.message);
                });
                return res.sendStatus(200);
              }

              // Telegram bot /start reads only the Telegram Contact Share
              // marker. Keep this check inside the Telegram webhook; the
              // browser auth deep-link/session flow remains untouched.
              let phoneVerified = false;
              try {
                const { data: phoneRow, error: phoneReadError } = await supabase
                  .from("telegram_users")
                  .select("telegram_phone")
                  .eq("telegram_id", fromId)
                  .maybeSingle();
                if (phoneReadError) throw phoneReadError;
                phoneVerified = Boolean(String(phoneRow?.telegram_phone || "").trim());
              } catch (phoneReadError) {
                console.error("[Telegram /start] phone verification lookup failed:", phoneReadError.message);
                await telegramApi("sendMessage", {
                  chat_id: chatId,
                  text: "⚠️ Telefon tasdiqlangan holatini tekshirishda vaqtinchalik xatolik yuz berdi. Iltimos, birozdan so‘ng /start buyrug‘ini qayta yuboring.",
                  reply_markup: storeMenuKeyboard(),
                }).catch((sendError) => console.error("[Telegram /start] verification status message failed:", sendError.message));
                return res.sendStatus(200);
              }

              const reply = phoneVerified
                ? "🌷 Assalomu alaykum!\n\n✅ Telefon raqamingiz avval tasdiqlangan. Gulii MARKET’dan foydalanish uchun pastdagi Do‘konni ochish tugmasini bosing."
                : "🌷 Assalomu alaykum!\n\nGulii MARKET’dan foydalanish uchun telefon raqamingizni yuboring.\n\n📱 Pastdagi tugmani bosing.";
              try {
                await telegramApi("sendMessage", {
                  chat_id: chatId,
                  text: reply,
                  reply_markup: phoneVerified ? storeMenuKeyboard() : authContactKeyboard(),
                  disable_web_page_preview: true,
                });
                console.log(`[Telegram /start] ${phoneVerified ? "phone already verified" : "phone contact required"}: ${fromId} (profile=${result?.created ? "created" : "updated"}, avatar=${result?.avatarUploaded ? "uploaded-to-r2" : result?.avatarUrl ? "existing-r2" : "unavailable"})`);
              } catch (sendError) {
                console.error("[Telegram /start] welcome message delivery failed:", sendError.message);
              }
              return res.sendStatus(200);
            }
            await telegramApi("sendMessage", { chat_id: chatId, text: "🌷 Guli Market’ga xush kelibsiz! Do‘konni Telegram menyusidagi tugma orqali ochishingiz mumkin.", reply_markup: storeMenuKeyboard() });
            return res.sendStatus(200);
          }

          if (chatId && contact?.phone_number) {
            if (!fromId || !contact.user_id || Number(contact.user_id) !== fromId) {
              await telegramApi("sendMessage", { chat_id: chatId, text: "❌ Faqat Telegram hisobingizga tegishli telefon raqamini yuboring. Pastdagi tugma orqali qayta urinib ko‘ring.", reply_markup: authContactKeyboard() });
              return res.sendStatus(200);
            }
            const phone = normalizePhone(contact.phone_number);
            if (!validPhone(phone)) {
              await telegramApi("sendMessage", { chat_id: chatId, text: "❌ Telefon raqami formati noto‘g‘ri. Pastdagi tugma orqali qayta yuboring.", reply_markup: authContactKeyboard() });
              return res.sendStatus(200);
            }

            if (!supabase) throw new Error("Supabase sozlanmagan; telefon raqami saqlanmadi");
            {
              const { data: authSession } = await supabase.from("auth_sessions").select("session_id,telegram_id,expires_at,is_verified,exchange_ticket_used,created_at").eq("telegram_id", fromId).eq("is_verified", false).eq("exchange_ticket_used", false).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(1).maybeSingle();
              // Persist the verified contact first. Do not mark a browser auth
              // session verified unless the canonical customer phone write succeeded.
              await persistVerifiedCustomerPhone(fromId, phone, message);
              if (authSession) {
                // Telegram itself has already proven ownership of this phone
                // number (contact.user_id === message.from.id, checked
                // above), so the browser session is verified directly here -
                // no separate OTP the user has to type is needed. The
                // browser learns this via GET /api/v1/auth/check-status.
                const { error } = await supabase.from("auth_sessions").update({ phone_number: phone, is_verified: true, verified_at: new Date().toISOString() }).eq("session_id", authSession.session_id).eq("is_verified", false);
                if (error) throw error;
                await telegramApi("sendMessage", { chat_id: chatId, text: "✅ Telefon raqamingiz tasdiqlandi. Brauzer avtomatik ravishda tizimga kiritmoqda.", reply_markup: storeMenuKeyboard() });
                return res.sendStatus(200);
              }
            }
            await telegramApi("sendMessage", { chat_id: chatId, text: "✅ Telefon raqamingiz Telegram orqali tasdiqlandi. Endi Telegram menyusidagi <b>Do‘konni ochish</b> tugmasidan foydalaning.", parse_mode: "HTML", reply_markup: storeMenuKeyboard() });
            return res.sendStatus(200);
          }

          if (chatId && /^\+?\d[\d\s().-]{6,}$/.test(text)) {
            await telegramApi("sendMessage", { chat_id: chatId, text: "❌ Telefon raqamini xabar sifatida yuborish autentifikatsiya qilmaydi. 📱 <b>Telefon raqamimni yuborish</b> tugmasidan foydalaning.", parse_mode: "HTML" });
            return res.sendStatus(200);
          }
          if (chatId && /^\/(shop|store)(?:@\w+)?/i.test(text)) {
            await telegramApi("sendMessage", { chat_id: chatId, text: "🛍 Do‘kon Telegram menyusidagi tugma orqali ochiladi.", reply_markup: storeMenuKeyboard() });
            return res.sendStatus(200);
          }
          return await handler(req, res, next);
        } catch (error) { console.error("[Telegram] webhook handler error:", error.message); return res.sendStatus(200); }
      };
    }
    return original.call(this, routePath, ...handlers);
  };
}
wrapWebhook();
// Customer order media posts and short status notices are intentionally disabled.
// Admin order notifications remain handled by telegramAdminBotProduction.
void configureTelegram();
