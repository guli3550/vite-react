// Realtime chat bridge with Telegram, browser guests and admin auth.
const express = require("express");
const crypto = require("crypto");
const { createClient } = require("@supabase/supabase-js");
const { resolveChatIdentity } = require("./chatIdentityResolver.js");
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || "";
const ADMIN_SECRET = process.env.ADMIN_SECRET || "";
const SUPABASE_URL = process.env.SUPABASE_URL || "";
const SUPABASE_KEY = process.env.SUPABASE_SECRET_KEY || "";
const supabase = SUPABASE_URL && SUPABASE_KEY ? createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
const ADMIN_CHAT_IDS = String(process.env.TELEGRAM_ADMIN_CHAT_IDS || "").split(",").map(v => v.trim()).filter(Boolean);
const clients = new Set();
const REALTIME_CHANNEL = "guli-chat-realtime";
let realtimeStarted = false;
let realtimeChannel = null;
// Only Cloudflare R2 avatar URLs may reach the admin chat. Client-supplied or
// legacy (t.me, Supabase, signed proxy) photo URLs are dropped.
const R2_AVATAR_URL_RE = /^https:\/\/(?:media\.gulii\.uz|pub-[a-z0-9-]+\.r2\.dev)\/avatars\//i;
function r2Avatar(value) { const url = String(value ?? "").trim(); return R2_AVATAR_URL_RE.test(url) ? url : null; }
function safeEqual(a, b) { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); }
function signGuest(id, exp) { return crypto.createHmac("sha256", ADMIN_SECRET || BOT_TOKEN).update(`${id}.${exp}`).digest("base64url"); }
function createGuestToken(id) { const exp = Date.now() + 30 * 24 * 60 * 60 * 1000; return `${id}.${exp}.${signGuest(id, exp)}`; }
// Accepts both guest-token shapes seen in production:
//  - legacy 3-part `${id}.${exp}.${sig}` (still produced by createGuestToken above)
//  - current 2-part `${base64url(JSON{guestId,exp})}.${sig}` issued by
//    chatGuestSessionHardeningPatch.js's GET /api/chat/guest-session, which is
//    the only guest-session endpoint the frontend calls today. Without this,
//    every currently-issued guest token failed verification here (Root Cause C).
function verifyGuest(req, expectedId) {
  if (!ADMIN_SECRET && !BOT_TOKEN) return false;
  const token = String(req.headers["x-guli-guest-token"] || "");
  const parts = token.split(".");
  if (parts.length === 3) {
    const [id, exp, sig] = parts;
    if (!id || !exp || !sig || Number(id) !== Number(expectedId) || Number(exp) <= Date.now()) return false;
    return safeEqual(sig, signGuest(id, Number(exp)));
  }
  if (parts.length === 2) {
    const [body, sig] = parts;
    if (!body || !sig) return false;
    const expected = crypto.createHmac("sha256", ADMIN_SECRET || BOT_TOKEN).update(body).digest("base64url");
    if (!safeEqual(sig, expected)) return false;
    try {
      const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
      return Number(payload.guestId) === Number(expectedId) && Number(payload.exp) > Date.now();
    } catch { return false; }
  }
  return false;
}
function signLinked(id, exp) { return crypto.createHmac("sha256", ADMIN_SECRET || BOT_TOKEN).update(`linked.${id}.${exp}`).digest("base64url"); }
function createLinkedToken(id) { const exp = Date.now() + 30 * 24 * 60 * 60 * 1000; return `linked.${id}.${exp}.${signLinked(id, exp)}`; }
function verifyLinked(req, expectedId) { if (!ADMIN_SECRET && !BOT_TOKEN) return false; const token = String(req.headers["x-guli-linked-token"] || ""); const [prefix, id, exp, sig] = token.split("."); if (prefix !== "linked" || !id || !exp || !sig || Number(id) !== Number(expectedId) || Number(exp) <= Date.now()) return false; return safeEqual(sig, signLinked(id, Number(exp))); }
function verifyTelegram(initData) { if (!BOT_TOKEN || !initData) return null; try { const p = new URLSearchParams(initData); const hash = p.get("hash"); const authDate = Number(p.get("auth_date")); if (!hash || !Number.isFinite(authDate) || Math.abs(Math.floor(Date.now() / 1000) - authDate) > 86400) return null; const pairs = []; p.forEach((v, k) => { if (k !== "hash") pairs.push(`${k}=${v}`); }); pairs.sort(); const secret = crypto.createHmac("sha256", "WebAppData").update(BOT_TOKEN).digest(); const calc = crypto.createHmac("sha256", secret).update(pairs.join("\n")).digest("hex"); if (!safeEqual(calc, hash)) return null; const u = JSON.parse(p.get("user") || "null"); return u?.id ? { id: Number(u.id), username: u.username || null, first_name: u.first_name || null } : null; } catch { return null; } }
function verifyLoginUrlPayload(payload) { if (!BOT_TOKEN || !payload?.id || !payload?.auth_date || !payload?.hash) return null; try { const authDate = Number(payload.auth_date); if (!Number.isFinite(authDate) || Math.abs(Math.floor(Date.now() / 1000) - authDate) > 86400) return null; const pairs = Object.entries(payload).filter(([key]) => key !== "hash" && payload[key] !== undefined && payload[key] !== null && payload[key] !== "").map(([key, value]) => `${key}=${value}`).sort(); const secret = crypto.createHash("sha256").update(BOT_TOKEN).digest(); const calc = crypto.createHmac("sha256", secret).update(pairs.join("\n")).digest("hex"); if (!safeEqual(calc, payload.hash)) return null; return { id: Number(payload.id), username: payload.username || null, first_name: payload.first_name || null, last_name: payload.last_name || null, photo_url: payload.photo_url || null }; } catch { return null; } }
function verifyAdmin(req) { const h = req.headers.authorization || ""; if (!h.startsWith("Bearer ") || !ADMIN_SECRET) return false; try { const [body, sig] = h.slice(7).split("."); if (!body || !sig) return false; const expected = crypto.createHmac("sha256", ADMIN_SECRET).update(body).digest("base64url"); if (!safeEqual(sig, expected)) return false; const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8")); return p.role === "admin" && Number(p.exp) > Date.now(); } catch { return false; } }
function customer(req) { return verifyTelegram(req.headers["x-telegram-init-data"] || ""); }
function authorizedForUser(req, id) {
  const n = Number(id);
  if (!Number.isSafeInteger(n) || n === 0) return false;
  // Use the same verified identity resolver as the message-send boundary.
  // This supports the canonical JWT issued after the existing Telegram bot
  // /start + contact verification flow, as well as Mini App, linked, and guest sessions.
  const identity = resolveChatIdentity(req);
  return Boolean(identity?.verified && Number(identity.telegramId) === n);
}
function sseSend(client, event, data) { try { client.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); } catch {} }
function deliverToClients(message) { for (const c of clients) { if (c.admin || Number(c.chatId) === Number(message?.telegram_id)) sseSend(c, "message", message); } }
function telegramMiniAppOnline(telegramId) { const id = Number(telegramId); return Number.isFinite(id) && [...clients].some(c => c.telegramMiniApp && Number(c.chatId) === id); }
globalThis.__GULI_TELEGRAM_MINIAPP_ONLINE = telegramMiniAppOnline;
const customerProfileCache = new Map();
// Coalesce concurrent history loads: a chat history can contain many messages
// from the same customer, and each message enrichment must share one profile lookup.
const customerProfileInflight = new Map();

function extractTelegramPhotoFileId(value) {
  try {
    const raw = String(value || "");
    const match = raw.match(/\/telegram-avatar\/\d+\/([^?/#]+)/i);
    return match ? decodeURIComponent(match[1]) : "";
  } catch { return ""; }
}

function signedAdminPhotoUrl(telegramId, fileId) {
  if (!ADMIN_SECRET || !telegramId || !fileId) return null;
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const signature = crypto.createHmac("sha256", ADMIN_SECRET)
    .update(`${telegramId}.${fileId}.${expires}`)
    .digest("base64url");
  return `/api/admin/users/${telegramId}/photo/${encodeURIComponent(fileId)}?expires=${expires}&signature=${encodeURIComponent(signature)}`;
}

async function getCachedCustomerProfile(telegramId) {
  const key = String(telegramId);
  const cached = customerProfileCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.customer;
  const pending = customerProfileInflight.get(key);
  if (pending) return pending;

  const lookup = loadCustomerProfile(telegramId);
  customerProfileInflight.set(key, lookup);
  try {
    return await lookup;
  } finally {
    if (customerProfileInflight.get(key) === lookup) customerProfileInflight.delete(key);
  }
}

async function loadCustomerProfile(telegramId) {
  const key = String(telegramId);
  const cached = customerProfileCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.customer;

  const customer = {};
  let latestOrder = null;
  // customers.telegram_photo_url is the R2 avatar fallback when users has none.
  let customerFallbackAvatar = null;
  try {
    const [{ data: user }, { data: canonicalUser }, { data: customerRow }, { data: latestOrderRow }] = await Promise.all([
      supabase?.from("telegram_users").select("telegram_id,username,first_name,last_name,telegram_phone,profile_photos").eq("telegram_id", telegramId).maybeSingle(),
      supabase?.from("users").select("telegram_id,phone_number,full_name,telegram_username,telegram_photo_url").eq("telegram_id", telegramId).maybeSingle(),
      supabase?.from("customers").select("telegram_id,phone,full_name,telegram_photo_url").eq("telegram_id", telegramId).maybeSingle(),
      supabase?.from("orders").select("order_number,username,first_name,phone,telegram_phone,status,total,created_at").eq("telegram_id", telegramId).order("created_at", { ascending: false }).limit(1).maybeSingle()
    ]);
    latestOrder = latestOrderRow;

    if (user) Object.assign(customer, user);
    if (canonicalUser) {
      if (!customer.username) customer.username = canonicalUser.telegram_username;
      if (!customer.first_name && canonicalUser.full_name) customer.first_name = canonicalUser.full_name;
      if (!customer.phone) customer.phone = canonicalUser.phone_number || null;
      if (!customer.telegram_photo_url) customer.telegram_photo_url = canonicalUser.telegram_photo_url || null;
    }
    if (customerRow) {
      if (!customer.phone) customer.phone = customerRow.phone || null;
      if (!customer.full_name) customer.full_name = customerRow.full_name || null;
      customerFallbackAvatar = customerRow.telegram_photo_url || null;
    }
    if (latestOrder) {
      if (!customer.phone) customer.phone = latestOrder.phone || latestOrder.telegram_phone || null;
      if (!customer.telegram_phone) customer.telegram_phone = latestOrder.telegram_phone || null;
      if (!customer.username) customer.username = latestOrder.username || null;
      if (!customer.first_name) customer.first_name = latestOrder.first_name || null;
    }

    const storedPhotoId =
      (Array.isArray(user?.profile_photos) && user.profile_photos.length ? String(user.profile_photos[0] || "") : "") ||
      extractTelegramPhotoFileId(canonicalUser?.telegram_photo_url);

    if (storedPhotoId) customer.photoFileId = storedPhotoId;

    // Telegram profile data is already persisted in the canonical users tables.
    // Keep the photo file id durable so leaving/blocking the bot does not erase
    // the profile shown in the admin chat.
    if (customer.photoFileId && supabase && (!Array.isArray(user?.profile_photos) || !user.profile_photos.includes(customer.photoFileId))) {
      try {
        await supabase.from("telegram_users").upsert({
          telegram_id: telegramId,
          username: customer.username || null,
          first_name: customer.first_name || null,
          last_name: customer.last_name || null,
          telegram_phone: customer.telegram_phone || customer.phone || null,
          profile_photos: [customer.photoFileId],
          profile_photo_synced_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        }, { onConflict: "telegram_id" });
      } catch {}
    }
  } catch (error) {
    console.warn("[Chat realtime] customer CRM/profile enrichment failed:", error.message);
  }

  // Telegram is an optional enrichment source; never let its network latency
  // hold chat delivery. Only query when the persisted profile lacks key fields.
  if (BOT_TOKEN && (!customer.username || !customer.first_name || !customer.photoFileId)) {
    try {
      const response = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/getChat?chat_id=${telegramId}`, { signal: AbortSignal.timeout(3500) });
      const result = await response.json().catch(() => null);
      const chat = result?.ok ? result.result : null;
      if (chat) {
        customer.username = customer.username || chat.username || null;
        customer.first_name = customer.first_name || chat.first_name || null;
        customer.last_name = customer.last_name || chat.last_name || null;
        const fileId = chat.photo?.big_file_id || chat.photo?.small_file_id || "";
        if (fileId) {
          customer.photoFileId = fileId;
          if (supabase) {
            try {
              await supabase.from("telegram_users").upsert({
                telegram_id: telegramId,
                username: customer.username || null,
                first_name: customer.first_name || null,
                last_name: customer.last_name || null,
                telegram_phone: customer.telegram_phone || customer.phone || null,
                profile_photos: [fileId],
                profile_photo_synced_at: new Date().toISOString(),
                updated_at: new Date().toISOString()
              }, { onConflict: "telegram_id" });
            } catch {}
          }
        }
      }
    } catch (error) {
      console.warn("[Chat realtime] Telegram profile refresh skipped:", error.message);
    }
  }

  // users.telegram_photo_url is canonical; customers.telegram_photo_url is the fallback.
  customer.photoUrl = r2Avatar(customer.telegram_photo_url) || r2Avatar(customerFallbackAvatar);

  try {
    const { count } = await supabase.from("orders").select("id", { count: "exact", head: true }).eq("telegram_id", telegramId);
    customer.orderCount = Number(count || 0);
    if (latestOrder) {
      customer.lastOrderNumber = latestOrder.order_number || null;
      customer.lastOrderStatus = latestOrder.status || null;
      customer.lastOrderTotal = latestOrder.total ?? null;
    }
  } catch {}

  customerProfileCache.set(key, { customer, expiresAt: Date.now() + 5 * 60 * 1000 });
  return customer;
}

function flattenMessageRow(row) {
  if (!row || typeof row !== "object") return row;
  const meta = row.metadata && typeof row.metadata === "object" ? row.metadata : {};
  const out = { ...row };
  if (!out.type && meta.type) out.type = meta.type;
  if (!out.mediaUrl && (meta.mediaUrl || meta.media_url)) out.mediaUrl = meta.mediaUrl || meta.media_url;
  if (!out.fileName && (meta.fileName || meta.file_name)) out.fileName = meta.fileName || meta.file_name;
  if (!out.mimeType && (meta.mimeType || meta.mime_type)) out.mimeType = meta.mimeType || meta.mime_type;
  if (out.audioDuration === undefined && meta.audioDuration !== undefined) out.audioDuration = meta.audioDuration;
  if (out.videoDuration === undefined && meta.videoDuration !== undefined) out.videoDuration = meta.videoDuration;
  if (!out.location && meta.location) out.location = meta.location;
  if (!out.pollOptions && meta.pollOptions) out.pollOptions = meta.pollOptions;
  if (!out.pollQuestion && meta.pollQuestion) out.pollQuestion = meta.pollQuestion;
  if (!out.replyToId && meta.replyToId) out.replyToId = meta.replyToId;
  if (!out.replyToText && meta.replyToText) out.replyToText = meta.replyToText;
  if (!out.replyToSender && meta.replyToSender) out.replyToSender = meta.replyToSender;
  return out;
}

async function enrichCustomerMessage(message) {
  if (!message) return message;
  const flat = flattenMessageRow(message);
  if (flat.sender !== "customer") return flat;
  const telegramId = Number(flat.telegram_id);
  if (!Number.isSafeInteger(telegramId) || telegramId === 0) return flat;

  const messageMeta = flat.metadata && typeof flat.metadata === "object" ? flat.metadata : {};
  if (telegramId < 0) {
    const guestName = flat.userName || messageMeta.userName || `Web Mijoz #${Math.abs(telegramId).toString().slice(-4)}`;
    // Browser guests have no verified Telegram avatar; never trust a client-supplied URL.
    const guestPhoto = r2Avatar(flat.userPhoto) || r2Avatar(messageMeta.userPhoto);
    return {
      ...flat,
      userName: guestName,
      userPhoto: guestPhoto,
      phone: messageMeta.phone || null,
      telegramUsername: messageMeta.telegramUsername || null,
      metadata: {
        ...messageMeta,
        source: messageMeta.source || "webapp",
        userName: guestName,
        userPhoto: guestPhoto,
      },
    };
  }

  const customer = await getCachedCustomerProfile(telegramId);
  // Preserve profile data already supplied by browser/guest clients while
  // allowing durable Telegram/CRM data to fill or override missing fields.
  const enrichedCustomer = { ...customer };
  if (!enrichedCustomer.username && messageMeta.telegramUsername) enrichedCustomer.username = String(messageMeta.telegramUsername).replace(/^@+/, "");
  if (!enrichedCustomer.phone && messageMeta.phone) enrichedCustomer.phone = String(messageMeta.phone);
  if (!enrichedCustomer.telegram_phone && messageMeta.phone) enrichedCustomer.telegram_phone = String(messageMeta.phone);
  // A client-supplied photo is only accepted when it is already an R2 avatar URL.
  if (!enrichedCustomer.photoUrl && messageMeta.userPhoto) enrichedCustomer.photoUrl = r2Avatar(messageMeta.userPhoto);
  const fullName = [enrichedCustomer.first_name, enrichedCustomer.last_name].filter(Boolean).join(" ").trim();
  const phone = enrichedCustomer.phone || enrichedCustomer.telegram_phone || null;
  const telegramUsername = enrichedCustomer.username || null;
  const resolvedName = fullName || enrichedCustomer.full_name || messageMeta.userName || telegramUsername || `Telegram #${telegramId}`;
  return {
    ...flat,
    userName: resolvedName,
    userPhoto: enrichedCustomer.photoUrl || null,
    phone,
    telegramUsername,
    metadata: {
      ...messageMeta,
      source: messageMeta.source || "telegram",
      userName: resolvedName,
      userPhoto: enrichedCustomer.photoUrl || null,
      phone,
      telegramUsername,
      customer: {
        ...enrichedCustomer,
        phone,
        telegramUsername,
        photoUrl: enrichedCustomer.photoUrl || null
      }
    }
  };
}

async function enrichCustomerMessages(rows) {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length) return [];
  const uniqueTgIds = [...new Set(
    list
      .filter(r => r && r.sender === "customer")
      .map(r => Number(r.telegram_id))
      .filter(id => Number.isSafeInteger(id) && id > 0)
  )];
  if (uniqueTgIds.length) {
    await Promise.all(uniqueTgIds.map(id => getCachedCustomerProfile(id).catch(() => ({}))));
  }
  return Promise.all(list.map(enrichCustomerMessage));
}

function currentOnlineIds() {
  return [...new Set(
    [...clients]
      .filter(c => !c.admin && Number.isFinite(Number(c.chatId)))
      .map(c => String(c.chatId))
  )];
}

let presenceTimer = null;
function schedulePresenceBroadcast() {
  if (presenceTimer) return;
  presenceTimer = setTimeout(() => {
    presenceTimer = null;
    const payload = { onlineTelegramIds: currentOnlineIds() };
    for (const c of clients) {
      if (c.admin) sseSend(c, "presence", payload);
    }
  }, 60);
}

function parseSinceCursor(rawSince) {
  const raw = String(rawSince || "").trim();
  if (!raw) return null;
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) return null;
  // 1 second overlap prevents dropping messages inserted in the same millisecond
  return new Date(Math.max(0, ms - 1000)).toISOString();
}

function parseBoundedLimit(rawLimit, fallback = 500, max = 1500) {
  const n = Number(rawLimit);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(Math.floor(n), max);
}

async function findExistingByClientMessageId(telegramId, clientMessageId) {
  const cid = String(clientMessageId || "").trim();
  if (!supabase || !cid || !Number.isSafeInteger(Number(telegramId))) return null;
  try {
    const { data, error } = await supabase
      .from("chat_messages")
      .select("*")
      .eq("telegram_id", Number(telegramId))
      .contains("metadata", { clientMessageId: cid })
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!error && data) return data;
  } catch {}
  return null;
}

async function publishRealtime(message) {
  if (!message) return;
  const enriched = await enrichCustomerMessage(message);
  deliverToClients(enriched);
  if (!realtimeChannel) return;
  try { await realtimeChannel.send({ type: "broadcast", event: "chat_message", payload: enriched }); }
  catch (error) { console.warn("[Chat realtime] broadcast failed:", error.message); }
}
// Canonical publisher exposed to Telegram webhook adapters. This keeps every
// persisted chat message on the same SSE/broadcast fanout path.
globalThis.__GULI_CHAT_PUBLISH__ = publishRealtime;
async function telegramSend(chatId, text) { if (!BOT_TOKEN || !chatId) return; try { const r = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true }) }); const j = await r.json().catch(() => null); if (!r.ok || !j?.ok) throw new Error(j?.description || `Telegram ${r.status}`); } catch (e) { console.warn("[Chat] Telegram notification failed:", e.message); } }
async function notifyAdmins(message) {
  if (message?.sender !== "customer") return;
  const id = Number(message.telegram_id);
  const who = id < 0 ? `Browser guest ${Math.abs(id)}` : `Telegram ${id}`;
  const text = `💬 <b>Yangi mijoz xabari</b>\\n\\n👤 ${who}\\n📝 ${String(message.text || "").slice(0, 300)}`;
  const tasks = [];
  if (ADMIN_CHAT_IDS.length) tasks.push(...ADMIN_CHAT_IDS.map(cid => telegramSend(cid, text)));
  if (globalThis.__GULI_WEB_PUSH_NOTIFY__) {
    const messageId = String(message.id || message.created_at || Date.now());
    tasks.push(Promise.resolve(globalThis.__GULI_WEB_PUSH_NOTIFY__({
      subscriberId: "admin",
      eventId: "admin-customer-chat:" + messageId,
      notification: {
        title: "GULI MARKET — yangi mijoz xabari 💬",
        body: String(message.text || "Sizga yangi xabar yuborildi").slice(0, 160),
        url: "/admin",
        tag: "guli-admin-chat-" + messageId
      }
    })).catch(error => console.warn("[Admin WebPush chat]", error.message)));
  }
  await Promise.all(tasks);
}
function startRealtime() {
  if (process.env.GULI_DISABLE_ONLINE_CHAT === 'true') {
    console.info('[GULI resource saver] online chat realtime disabled by GULI_DISABLE_ONLINE_CHAT.');
    return;
  }
  if (realtimeStarted || !supabase) return;
  realtimeStarted = true;
  realtimeChannel = supabase.channel(REALTIME_CHANNEL, { config: { broadcast: { self: true } } });
  realtimeChannel.on("broadcast", { event: "chat_message" }, payload => deliverToClients(payload.payload));
  realtimeChannel.on("broadcast", { event: "chat_read" }, payload => {
    const data = payload?.payload || {};
    for (const client of clients) {
      if (client.admin || Number(client.chatId) === Number(data.telegram_id)) sseSend(client, "read_receipt", data);
    }
  });
  realtimeChannel.subscribe(status => console.log(`[Chat realtime] ${status}`));
}
function handleSseStream(req, res) {
  if (process.env.GULI_DISABLE_ONLINE_CHAT === "true") {
    return res.status(410).json({ success: false, code: "ONLINE_CHAT_DISABLED", message: "Online chat vaqtincha o‘chirilgan. Qo‘llab-quvvatlash kanali orqali bog‘laning." });
  }
  const rawId = String(req.params.telegram_id || "");
  const isAdmin = rawId === "all" && verifyAdmin(req);
  if (!isAdmin && !authorizedForUser(req, rawId)) {
    return res.status(401).json({ success: false, message: "Chat sessiyasi tasdiqlanmadi" });
  }
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();
  const client = { res, chatId: isAdmin ? null : Number(rawId), admin: isAdmin, telegramMiniApp: !isAdmin && Boolean(req.headers["x-telegram-init-data"]) };
  clients.add(client);
  sseSend(client, "ready", { ok: true, serverTime: new Date().toISOString() });
  if (isAdmin) {
    sseSend(client, "presence", { onlineTelegramIds: currentOnlineIds() });
  } else {
    schedulePresenceBroadcast();
  }
  const heartbeat = setInterval(() => { try { res.write(`: heartbeat ${Date.now()}\n\n`); } catch {} }, 25000);
  req.on("close", () => {
    clearInterval(heartbeat);
    clients.delete(client);
    if (!isAdmin) schedulePresenceBroadcast();
  });
}

async function queryAdminHistory(req, res) {
  if (!verifyAdmin(req)) return res.status(401).json({ success: false, message: "Admin sessiyasi tasdiqlanmadi" });
  if (!supabase) return res.status(503).json({ success: false, message: "Chat bazasi sozlanmagan" });
  const sinceIso = parseSinceCursor(req.query?.since);
  const limit = parseBoundedLimit(req.query?.limit, sinceIso ? 500 : 800, 2000);
  let query = supabase.from("chat_messages").select("*");
  if (sinceIso) {
    query = query.gte("created_at", sinceIso).order("created_at", { ascending: true }).limit(limit);
  } else {
    // Load the most recent `limit` rows, then reverse to chronological ascending order
    query = query.order("created_at", { ascending: false }).limit(limit);
  }
  const { data, error } = await query;
  if (error) {
    console.warn("[Chat realtime] admin history failed:", error.message);
    return res.status(500).json({ success: false, message: "Chat tarixini yuklashda xatolik" });
  }
  const rows = sinceIso ? (data || []) : [...(data || [])].reverse();
  const enriched = await enrichCustomerMessages(rows);
  return res.json({ success: true, data: enriched, meta: { serverTime: new Date().toISOString(), incremental: Boolean(sinceIso) } });
}

async function queryUserHistory(req, res) {
  const rawId = String(req.params.telegram_id || "");
  const isAdmin = rawId === "all" && verifyAdmin(req);
  if (!isAdmin && !authorizedForUser(req, rawId)) return res.status(401).json({ success: false, message: "Chat sessiyasi tasdiqlanmadi" });
  if (!supabase) return res.status(503).json({ success: false, message: "Chat bazasi sozlanmagan" });
  const sinceIso = parseSinceCursor(req.query?.since);
  const limit = parseBoundedLimit(req.query?.limit, 400, 1000);
  let query = supabase.from("chat_messages").select("*").eq("telegram_id", rawId);
  if (sinceIso) {
    query = query.gte("created_at", sinceIso).order("created_at", { ascending: true }).limit(limit);
  } else {
    query = query.order("created_at", { ascending: false }).limit(limit);
  }
  const { data, error } = await query;
  if (error) return res.status(500).json({ success: false, message: "Chat tarixini yuklashda xatolik" });
  const rows = sinceIso ? (data || []) : [...(data || [])].reverse();
  const enriched = await enrichCustomerMessages(rows);
  return res.json({ success: true, data: enriched, meta: { serverTime: new Date().toISOString(), incremental: Boolean(sinceIso) } });
}

function patchGet() {
  const original = express.application.get;
  express.application.get = function patchedGet(routePath, ...handlers) {
    if (routePath === "/api/admin/users/:telegramId/photo/:fileId") return original.call(this, routePath, async (req, res) => {
      try {
        const telegramId = Number(req.params.telegramId);
        const fileId = String(req.params.fileId || "");
        const expires = Number(req.query.expires);
        const signature = String(req.query.signature || "");
        if (!ADMIN_SECRET || !Number.isSafeInteger(telegramId) || !fileId || !Number.isFinite(expires) || expires < Math.floor(Date.now() / 1000)) return res.status(403).end();
        const expected = crypto.createHmac("sha256", ADMIN_SECRET).update(`${telegramId}.${fileId}.${expires}`).digest("base64url");
        if (!safeEqual(signature, expected)) return res.status(403).end();
        const fileResult = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/getFile?file_id=${encodeURIComponent(fileId)}`);
        const fileJson = await fileResult.json().catch(() => null);
        if (!fileResult.ok || !fileJson?.ok || !fileJson.result?.file_path) return res.status(404).end();
        const image = await fetch(`https://api.telegram.org/file/bot${BOT_TOKEN}/${fileJson.result.file_path}`);
        if (!image.ok) return res.status(502).end();
        res.set("Content-Type", image.headers.get("content-type") || "image/jpeg");
        res.set("Cache-Control", "private, max-age=3600");
        return res.send(Buffer.from(await image.arrayBuffer()));
      } catch (error) {
        console.warn("[Chat realtime] profile photo proxy failed:", error.message);
        return res.status(502).end();
      }
    });
    if (routePath === "/api/chat/guest-session/:guest_id") return original.call(this, routePath, (req, res) => { const id = Number(req.params.guest_id); if (!Number.isSafeInteger(id) || id >= 0 || id < -9007199254740991) return res.status(400).json({ success: false, message: "Noto‘g‘ri guest ID" }); if (!ADMIN_SECRET && !BOT_TOKEN) return res.status(503).json({ success: false, message: "Chat auth secret sozlanmagan" }); return res.json({ success: true, guest_id: id, token: createGuestToken(id), expires_in: 2592000 }); });
    if (routePath === "/api/admin/chat/messages") return original.call(this, routePath, queryAdminHistory);
    if (routePath === "/api/chat/messages/:telegram_id") return original.call(this, routePath, queryUserHistory);
    if (routePath === "/api/chat/stream/:telegram_id") return original.call(this, routePath, handleSseStream);
    return original.call(this, routePath, ...handlers);
  };
}
const { install } = require('./routeRegistry.js');
install("get", "/api/admin/chat/messages", queryAdminHistory);
install("get", "/api/admin/chat/presence", async (req, res) => {
  if (!verifyAdmin(req)) return res.status(401).json({ success: false, message: "Admin sessiyasi tasdiqlanmadi" });
  res.json({ success: true, data: { onlineTelegramIds: currentOnlineIds() } });
});
install("post", "/api/chat/read", async (req, res) => {
  if (!verifyAdmin(req)) return res.status(401).json({ success: false, message: "Admin sessiyasi tasdiqlanmadi" });
  if (!supabase) return res.status(503).json({ success: false, message: "Chat bazasi sozlanmagan" });
  const telegramId = String(req.body?.telegram_id || "").trim();
  if (!/^-?\d+$/.test(telegramId) || Number(telegramId) === 0) {
    return res.status(400).json({ success: false, message: "Mijoz ID noto'g'ri" });
  }
  const { data: rows, error: readError } = await supabase.from("chat_messages")
    .select("id,metadata")
    .eq("telegram_id", Number(telegramId))
    .eq("sender", "customer")
    .order("created_at", { ascending: false })
    .limit(200);
  if (readError) return res.status(500).json({ success: false, message: "O'qilgan holat saqlanmadi" });
  const readAt = new Date().toISOString();
  const unreadRows = (rows || []).filter(r => !r?.metadata?.read_at);
  const ids = [];
  for (let i = 0; i < unreadRows.length; i += 10) {
    const chunk = unreadRows.slice(i, i + 10);
    await Promise.all(chunk.map(async (row) => {
      const metadata = { ...(row.metadata || {}), read_at: readAt, read_by: "admin" };
      const { error } = await supabase.from("chat_messages").update({ metadata }).eq("id", row.id);
      if (!error) ids.push(String(row.id));
    }));
  }
  if (ids.length) {
    const payload = { telegram_id: Number(telegramId), message_ids: ids, read_at: readAt, read_by: "admin" };
    for (const client of clients) {
      if (client.admin || Number(client.chatId) === Number(telegramId)) sseSend(client, "read_receipt", payload);
    }
    if (realtimeChannel) {
      try { await realtimeChannel.send({ type: "broadcast", event: "chat_read", payload }); } catch {}
    }
  }
  return res.json({ success: true, data: { message_ids: ids, read_at: readAt } });
});
install("post", "/api/chat/customer-read", async (req, res) => {
  if (!supabase) return res.status(503).json({ success: false, message: "Chat bazasi sozlanmagan" });
  const identity = resolveChatIdentity(req);
  const telegramId = identity?.verified ? Number(identity.telegramId) : null;
  if (!telegramId) return res.status(401).json({ success: false, message: "Mijoz sessiyasi tasdiqlanmadi" });
  const { data: rows, error: readError } = await supabase.from("chat_messages")
    .select("id,metadata")
    .eq("telegram_id", telegramId)
    .eq("sender", "admin")
    .order("created_at", { ascending: false })
    .limit(200);
  if (readError) return res.status(500).json({ success: false, message: "O'qilgan holat saqlanmadi" });
  const readAt = new Date().toISOString();
  const unreadRows = (rows || []).filter(r => !r?.metadata?.read_at);
  const ids = [];
  for (let i = 0; i < unreadRows.length; i += 10) {
    const chunk = unreadRows.slice(i, i + 10);
    await Promise.all(chunk.map(async (row) => {
      const metadata = { ...(row.metadata || {}), read_at: readAt, read_by: "customer" };
      const { error } = await supabase.from("chat_messages").update({ metadata }).eq("id", row.id);
      if (!error) ids.push(String(row.id));
    }));
  }
  if (ids.length) {
    const payload = { telegram_id: telegramId, message_ids: ids, read_at: readAt, read_by: "customer" };
    for (const client of clients) {
      if (client.admin || Number(client.chatId) === telegramId) sseSend(client, "read_receipt", payload);
    }
  }
  return res.json({ success: true, data: { message_ids: ids, read_at: readAt } });
});
install("post", "/api/chat/admin-notification", async (req, res) => {
  if (!verifyAdmin(req)) return res.status(401).json({ success: false, message: "Admin sessiyasi tasdiqlanmadi" });
  const telegramId = Number(req.body?.telegram_id || 0);
  const text = String(req.body?.text || "").trim();
  if (!Number.isSafeInteger(telegramId) || telegramId <= 0 || !text || text.length > 4000) {
    return res.status(400).json({ success: false, message: "Telegram ID yoki bildirishnoma matni noto‘g‘ri" });
  }
  if (!BOT_TOKEN) return res.status(503).json({ success: false, message: "Telegram bot token sozlanmagan" });
  try {
    const response = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: telegramId, text, disable_web_page_preview: true, reply_markup: { inline_keyboard: [[{ text: "🛍️ Gulii MARKET", url: "https://gulii.uz" }]] } }),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.ok) {
      return res.status(502).json({ success: false, message: result?.description || "Telegram bildirishnomasini yuborib bo‘lmadi" });
    }
    return res.status(200).json({ success: true, data: { message_id: result.result?.message_id || null } });
  } catch (error) {
    console.warn("[Order notification] Telegram send failed:", error.message);
    return res.status(502).json({ success: false, message: "Telegram bildirishnomasini yuborishda xatolik" });
  }
});

install("post", "/api/chat/admin-reply", async (req, res) => {
  if (!verifyAdmin(req)) return res.status(401).json({ success: false, message: "Admin sessiyasi tasdiqlanmadi" });
  if (!supabase) return res.status(503).json({ success: false, message: "Chat bazasi sozlanmagan" });
  const telegramId = String(req.body?.telegram_id || "").trim();
  if (!/^-?\d+$/.test(telegramId) || Number(telegramId) === 0) {
    return res.status(400).json({ success: false, message: "Mijoz ID noto‘g‘ri" });
  }
  let text = String(req.body?.text || "").trim();
  let metadata = req.body?.metadata && typeof req.body.metadata === "object" ? { ...req.body.metadata } : {};
  let mediaUrl = String(req.body?.media_url || req.body?.mediaUrl || metadata.mediaUrl || metadata.media_url || "").trim();
  const mediaType = String(req.body?.type || metadata.type || "").toLowerCase();
  const hasRichPayload = Boolean(mediaUrl || metadata.location || (Array.isArray(metadata.pollOptions) && metadata.pollOptions.length));
  if (!text && !hasRichPayload) {
    return res.status(400).json({ success: false, message: "Xabar matni yoki media birikma majburiy" });
  }
  const clientMsgId = String(req.body?.client_message_id || req.body?.clientMessageId || metadata.clientMessageId || metadata.client_message_id || "").trim();
  if (clientMsgId) {
    metadata.clientMessageId = clientMsgId;
    const duplicate = await findExistingByClientMessageId(Number(telegramId), clientMsgId);
    if (duplicate) {
      return res.status(200).json({ success: true, data: flattenMessageRow(duplicate), duplicate: true });
    }
  }

  if (mediaUrl && mediaUrl.startsWith("data:") && typeof globalThis.__GULI_CHAT_PERSIST_MEDIA__ === "function") {
    try {
      const stored = await globalThis.__GULI_CHAT_PERSIST_MEDIA__({
        telegramId: Number(telegramId),
        type: mediaType || "file",
        mediaUrl,
        fileName: metadata.fileName || metadata.file_name || req.body?.fileName || "file"
      });
      mediaUrl = stored.mediaUrl || mediaUrl;
      metadata = {
        ...metadata,
        mediaUrl,
        mediaPath: stored.mediaPath || metadata.mediaPath,
        fileName: stored.fileName || metadata.fileName,
        mimeType: stored.mimeType || metadata.mimeType,
        type: stored.type || mediaType || "file",
        telegramMediaUrl: stored.telegramMediaUrl || metadata.telegramMediaUrl
      };
    } catch (e) {
      console.warn("[Chat admin reply] media persistence failed:", e.message);
      return res.status(400).json({ success: false, message: e?.message || "Media faylini saqlab bo‘lmadi" });
    }
  }
  const effectiveType = String(metadata.type || mediaType || (mediaUrl ? "file" : "text")).toLowerCase();
  if (mediaUrl && !metadata.mediaUrl) metadata.mediaUrl = mediaUrl;
  if (!metadata.type && effectiveType !== "text") metadata.type = effectiveType;
  if (!text) {
    text =
      effectiveType === "image" ? "📷 Rasm"
        : effectiveType === "video_note" ? "📹 Dumaloq video"
          : effectiveType === "video" ? "🎬 Video"
            : effectiveType === "audio" || effectiveType === "voice" ? "🎙️ Ovozli xabar"
              : effectiveType === "location" ? `📍 ${metadata.location?.address || "Geolokatsiya"}`
                : effectiveType === "poll" ? String(metadata.pollQuestion || "📊 So‘rovnoma")
                  : `📄 ${metadata.fileName || "Fayl"}`;
  }

  const { data, error } = await supabase.from("chat_messages")
    .insert([{ telegram_id: Number(telegramId), sender: "admin", text, metadata }])
    .select("*").single();
  if (error) return res.status(500).json({ success: false, message: "Xabar saqlanmadi" });
  const normalized = flattenMessageRow(data);
  await publishRealtime(normalized);
  try {
    const { notifyCustomerAdminChat } = require("./customerNotificationService");
    await notifyCustomerAdminChat(normalized, req);
  } catch (e) {
    console.warn("[Chat admin reply] Telegram notification failed:", e.message);
  }
  return res.status(201).json({ success: true, data: normalized });
});

install("get", "/api/chat/stream/:telegram_id", handleSseStream);
install("post", "/api/chat/browser-login", async (req, res) => { const user = verifyLoginUrlPayload(req.body || {}); if (!user) return res.status(401).json({ success: false, message: "Telegram browser avtorizatsiyasi yaroqsiz yoki muddati tugagan" }); if (!ADMIN_SECRET && !BOT_TOKEN) return res.status(503).json({ success: false, message: "Chat auth secret sozlanmagan" }); return res.json({ success: true, data: { telegram_id: user.id, username: user.username, first_name: user.first_name, last_name: user.last_name, photo_url: user.photo_url, token: createLinkedToken(user.id), expires_in: 2592000 } }); });
function patchChatPost() {
  const original = express.application.post;
  express.application.post = function patchedPost(routePath, ...handlers) {
    if (routePath === "/api/chat/messages" && handlers.length) {
      const index = handlers.length - 1;
      const handler = handlers[index];
      handlers[index] = async function secureChatPost(req, res, next) {
        const sender = String(req.body?.sender || "").toLowerCase();
        const id = Number(req.body?.telegram_id || 0);
        if (sender === "customer" || sender === "user") {
          const identity = resolveChatIdentity(req);
          if (!identity?.verified || !id || Number(identity.telegramId) !== id) return res.status(401).json({ success: false, message: "Mijoz sessiyasi tasdiqlanmadi" });
          req.body.sender = "customer";
          req.body.telegram_id = id;
        } else if (sender === "admin") {
          if (!verifyAdmin(req)) return res.status(401).json({ success: false, message: "Admin sessiyasi tasdiqlanmadi" });
        } else {
          return res.status(400).json({ success: false, message: "Noto‘g‘ri chat jo‘natuvchisi" });
        }
        const clientMsgId = String(req.body?.client_message_id || req.body?.clientMessageId || req.body?.metadata?.clientMessageId || req.body?.metadata?.client_message_id || "").trim();
        if (clientMsgId) {
          const duplicate = await findExistingByClientMessageId(id, clientMsgId);
          if (duplicate) {
            return res.status(200).json({ success: true, data: flattenMessageRow(duplicate), duplicate: true });
          }
        }
        let payload = null;
        const originalJson = res.json.bind(res);
        res.json = body => { payload = body; return originalJson(body); };
        const result = await handler(req, res, next);
        if (payload?.success && payload?.data) {
          const normalized = flattenMessageRow(payload.data);
          await publishRealtime(normalized);
          await notifyAdmins(normalized);
        }
        return result;
      };
    }
    return original.call(this, routePath, ...handlers);
  };
}
patchGet(); patchChatPost();
setImmediate(startRealtime);
