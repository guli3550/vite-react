"use strict";

// Treat a normal private-chat /start as the same customer registration event
// as opening Telegram Mini App. Browser auth deep-links remain on their
// existing phone-verification path.
const express = require("express");

const BOT_TOKEN = String(process.env.TELEGRAM_BOT_TOKEN || "").trim();
const WEBHOOK_PATH = "/api/telegram/webhook";

async function sendTelegramMessage(chatId, text) {
  if (!BOT_TOKEN || !chatId) return;
  const response = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      chat_id: Number(chatId),
      text,
      disable_web_page_preview: true,
      reply_markup: { remove_keyboard: true },
    }),
    signal: AbortSignal.timeout(10000),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.ok) {
    throw new Error(payload?.description || `Telegram sendMessage HTTP ${response.status}`);
  }
}

const originalPost = express.application.post;
express.application.post = function telegramStartRegistrationPost(path, ...handlers) {
  if (path !== WEBHOOK_PATH || !handlers.length) {
    return originalPost.call(this, path, ...handlers);
  }

  const wrapped = [...handlers];
  const index = wrapped.length - 1;
  const originalHandler = wrapped[index];

  wrapped[index] = async function handleTelegramStartRegistration(req, res, next) {
    const message = req.body?.message;
    const text = String(message?.text || "").trim();
    const match = text.match(/^\/start(?:@\w+)?(?:\s+(.+))?$/i);
    const chatId = Number(message?.chat?.id || 0);
    const telegramId = Number(message?.from?.id || 0);
    const isPrivateChat = message?.chat?.type === "private" && chatId > 0 && chatId === telegramId;

    // Keep /start auth_<uuid> untouched: it belongs to browser phone auth.
    const payload = String(match?.[1] || "").trim();
    if (!match || !isPrivateChat || /^auth_[0-9a-f-]{36}$/i.test(payload)) {
      return originalHandler.call(this, req, res, next);
    }

    try {
      const syncProfile = globalThis.__GULI_SYNC_TELEGRAM_PROFILE_FROM_BOT__;
      if (typeof syncProfile !== "function") {
        throw new Error("Canonical Telegram profile sync runtime is not loaded");
      }

      const from = message.from || {};
      const result = await syncProfile({
        id: telegramId,
        username: from.username || null,
        first_name: from.first_name || null,
        last_name: from.last_name || null,
      });

      const fullName = [from.first_name, from.last_name].filter(Boolean).join(" ").trim();
      const text = result?.created
        ? `🌷 Xush kelibsiz, ${fullName || "mijoz"}!\n\nGULI MARKET’da ro‘yxatdan o‘tishingiz muvaffaqiyatli yakunlandi. Endi do‘konni ochib xarid qilishingiz mumkin. 🛍️`
        : `🌷 ${fullName || "Salom"}! GULI MARKET profilingiz Telegram ma’lumotlari va profil rasmingiz bilan yangilandi.\n\nBuyurtmalaringiz va mijoz tarixingiz saqlangan. 🛍️`;

      await sendTelegramMessage(chatId, text);
      console.log(`[GULI Telegram /start] customer profile synced: ${telegramId} (${result?.created ? "created" : "updated"})`);
      return res.sendStatus(200);
    } catch (error) {
      console.error("[GULI Telegram /start] registration failed:", error.message);
      try {
        await sendTelegramMessage(chatId, "⚠️ Ro‘yxatdan o‘tishda vaqtinchalik xatolik yuz berdi. Iltimos, birozdan so‘ng /start buyrug‘ini qayta yuboring.");
      } catch (sendError) {
        console.warn("[GULI Telegram /start] error reply failed:", sendError.message);
      }
      return res.sendStatus(200);
    }
  };

  return originalPost.call(this, path, ...wrapped);
};

console.log("[GULI Telegram] /start automatic customer registration patch loaded.");
