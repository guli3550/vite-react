// Private chat media storage bridge.
// Stores new customer/admin chat attachments in private Cloudflare R2; legacy Supabase reads remain supported.
const express = require("express");
const crypto = require("crypto");
const { createClient } = require("@supabase/supabase-js");
const { verifyAccessToken } = require("./guliCustomAuth.js");
const { uploadMedia: uploadR2Media, getR2Storage, createPrivateReadUrl } = require("./r2StorageRuntime.js");

const SUPABASE_URL = String(process.env.SUPABASE_URL || "").trim();
const SUPABASE_KEY = String(process.env.SUPABASE_SECRET_KEY || "").trim();
const ADMIN_SECRET = String(process.env.ADMIN_SECRET || "").trim();
const BOT_TOKEN = String(process.env.TELEGRAM_BOT_TOKEN || "").trim();
const SIGNING_SECRET = ADMIN_SECRET || BOT_TOKEN;
const BUCKET = "chat-media";
const MAX_BYTES = 20 * 1024 * 1024; // 20 MB for video, voice, PDF, docs, images
const TOKEN_TTL = 7 * 24 * 60 * 60 * 1000;
const ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "audio/webm",
  "audio/ogg",
  "audio/mp4",
  "audio/mpeg",
  "audio/wav",
  "audio/aac",
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/3gpp",
  "application/pdf",
  "text/plain",
  "application/zip",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
];
let bucketVerifiedThisProcess = false;
const supabase = SUPABASE_URL && SUPABASE_KEY ? createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
const MEDIA_RETRY_ATTEMPTS = 3;
const MEDIA_RETRY_DELAYS_MS = [250, 700];
const MEDIA_FETCH_TIMEOUT_MS = 20000;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function retryMediaOperation(stage, operation, details = {}) {
  let lastError;
  for (let attempt = 1; attempt <= MEDIA_RETRY_ATTEMPTS; attempt += 1) {
    try { return await operation(); }
    catch (error) {
      lastError = error;
      console.warn("[Chat media] operation failed", {
        stage, attempt, maxAttempts: MEDIA_RETRY_ATTEMPTS,
        errorName: error?.name || "Error",
        message: String(error?.message || error).slice(0, 240),
        ...details,
      });
      if (attempt < MEDIA_RETRY_ATTEMPTS) await sleep(MEDIA_RETRY_DELAYS_MS[attempt - 1] || 1000);
    }
  }
  throw lastError || new Error(`Chat media operation failed: ${stage}`);
}
async function fetchMediaWithRetry(url, stage) {
  return retryMediaOperation(stage, async () => {
    const response = await fetch(url, { signal: AbortSignal.timeout(MEDIA_FETCH_TIMEOUT_MS) });
    if (!response.ok && [408, 425, 429, 500, 502, 503, 504].includes(response.status)) {
      throw new Error(`${stage} HTTP ${response.status}`);
    }
    return response;
  });
}


const originalJson = express.json;
express.json = function chatMediaJson(options = {}) { return originalJson.call(this, { ...options, limit: "30mb" }); };
function safeEqual(a, b) { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); }
function admin(req) {
  const secret = ADMIN_SECRET || BOT_TOKEN;
  if (!secret) return false;
  const h = String(req.headers.authorization || "");
  if (!h.startsWith("Bearer ")) return false;
  try {
    const [body, sig] = h.slice(7).split(".");
    if (!body || !sig) return false;
    const expected = crypto.createHmac("sha256", ADMIN_SECRET || secret).update(body).digest("base64url");
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    const validSig = safeEqual(sig, expected) || safeEqual(sig, crypto.createHmac("sha256", secret).update(body).digest("base64url"));
    return validSig && p.role === "admin" && Number(p.exp) > Date.now();
  } catch { return false; }
}
function telegramUser(initData) {
  if (!BOT_TOKEN || !initData) return null;
  try {
    const p = new URLSearchParams(initData); const hash = p.get("hash"); const authDate = Number(p.get("auth_date"));
    if (!hash || !Number.isFinite(authDate) || Math.abs(Math.floor(Date.now() / 1000) - authDate) > 86400) return null;
    const pairs = []; p.forEach((v, k) => { if (k !== "hash") pairs.push(`${k}=${v}`); }); pairs.sort();
    const secret = crypto.createHmac("sha256", "WebAppData").update(BOT_TOKEN).digest();
    const calc = crypto.createHmac("sha256", secret).update(pairs.join("\n")).digest("hex");
    if (!safeEqual(calc, hash)) return null; const u = JSON.parse(p.get("user") || "null"); return u?.id ? Number(u.id) : null;
  } catch { return null; }
}
function chatTokenValid(req, id) {
  const n = Number(id), secret = SIGNING_SECRET; if (!secret) return false;
  const linked = String(req.headers["x-guli-linked-token"] || ""); const lp = linked.split(".");
  if (lp.length === 4 && lp[0] === "linked" && Number(lp[1]) === n && Number(lp[2]) > Date.now()) {
    const expected = crypto.createHmac("sha256", secret).update(`linked.${lp[1]}.${lp[2]}`).digest("base64url"); if (safeEqual(lp[3], expected)) return true;
  }
  const guest = String(req.headers["x-guli-guest-token"] || ""); const gp = guest.split(".");
  if (gp.length === 3 && Number(gp[0]) === n && Number(gp[1]) > Date.now()) {
    const expected = crypto.createHmac("sha256", secret).update(`${gp[0]}.${gp[1]}`).digest("base64url"); if (safeEqual(gp[2], expected)) return true;
  }
  if (gp.length === 2) { try { const expected = crypto.createHmac("sha256", secret).update(gp[0]).digest("base64url"); const p = JSON.parse(Buffer.from(gp[0], "base64url").toString("utf8")); if (safeEqual(gp[1], expected) && (Number(p.guestId) === n || !n) && Number(p.exp) > Date.now()) return true; } catch {} }
  return false;
}
function customCustomer(req) { const h = String(req.headers.authorization || ""); if (!h.startsWith("Bearer ")) return null; return verifyAccessToken(h.slice(7)); }
function authorized(req, id) { if (admin(req)) return true; const n = Number(id); const tg = telegramUser(String(req.headers["x-telegram-init-data"] || "")); if (tg && tg === n) return true; const jwt = customCustomer(req); if (jwt && Number(jwt.telegram_id) === n) return true; return chatTokenValid(req, n); }
function decodeData(raw) {
  const s = String(raw || "").replace(/^data:[^;]+(?:;[^;,]+)*;base64,/i, "");
  const maxB64Len = Math.ceil(MAX_BYTES * 1.42) + 64;
  if (!s || s.length % 4 === 1 || !/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw new Error("Fayl noto‘g‘ri kodlangan");
  if (s.length > maxB64Len) throw new Error("Fayl hajmi 20 MB dan oshmasligi kerak");
  const b = Buffer.from(s, "base64");
  if (!b.length || b.length > MAX_BYTES) throw new Error("Fayl hajmi 20 MB dan oshmasligi kerak");
  return b;
}
function canonicalMimeAlias(mime) {
  const base = String(mime || "").toLowerCase().split(";")[0].trim();
  const aliases = {
    "image/jpg": "image/jpeg",
    "audio/mp3": "audio/mpeg",
    "audio/x-mpeg": "audio/mpeg",
    "audio/x-wav": "audio/wav",
    "audio/wave": "audio/wav",
    "audio/x-m4a": "audio/mp4",
    "audio/m4a": "audio/mp4",
    "video/x-m4v": "video/mp4",
    "application/x-pdf": "application/pdf",
  };
  return aliases[base] || base;
}
function mimeFromFilename(name, typeHint) {
  const lower = String(name || "").toLowerCase();
  const extMap = {
    ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif",
    ".webm": typeHint === "audio" ? "audio/webm" : "video/webm",
    ".ogg": "audio/ogg", ".oga": "audio/ogg", ".opus": "audio/ogg",
    ".mp3": "audio/mpeg", ".wav": "audio/wav", ".aac": "audio/aac", ".m4a": "audio/mp4",
    ".mp4": typeHint === "audio" ? "audio/mp4" : "video/mp4",
    ".mov": "video/quicktime", ".3gp": "video/3gpp",
    ".pdf": "application/pdf", ".txt": "text/plain", ".zip": "application/zip",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xls": "application/vnd.ms-excel",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  };
  for (const [ext, m] of Object.entries(extMap)) {
    if (lower.endsWith(ext)) return m;
  }
  return "";
}
function extFor(mime, name) {
  const n = String(name || "").split(".").pop().toLowerCase().replace(/[^a-z0-9]/g, "");
  const safeExts = new Set(["jpg", "jpeg", "png", "webp", "gif", "webm", "ogg", "oga", "opus", "mp4", "m4a", "mp3", "wav", "aac", "mov", "3gp", "pdf", "txt", "zip", "doc", "docx", "xls", "xlsx"]);
  if (n && safeExts.has(n)) return n;
  const map = {
    "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif",
    "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/mpeg": "mp3", "audio/wav": "wav", "audio/aac": "aac",
    "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov", "video/3gpp": "3gp",
    "application/pdf": "pdf", "text/plain": "txt", "application/zip": "zip",
    "application/msword": "doc",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "application/vnd.ms-excel": "xls",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  };
  return map[canonicalMimeAlias(mime)] || "bin";
}
function validMime(mime) {
  const m = canonicalMimeAlias(mime);
  return ALLOWED_MIME_TYPES.includes(m);
}
function sniffMime(buffer, fileName, typeHint) {
  if (!buffer || buffer.length < 4) return "";
  const h = buffer.subarray(0, 16);
  if (h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff) return "image/jpeg";
  if (h.toString("hex", 0, 8) === "89504e470d0a1a0a") return "image/png";
  if (h.toString("ascii", 0, 4) === "RIFF" && h.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  if (h.toString("ascii", 0, 4) === "RIFF" && h.toString("ascii", 8, 12) === "WAVE") return "audio/wav";
  if (h.toString("ascii", 0, 6) === "GIF87a" || h.toString("ascii", 0, 6) === "GIF89a") return "image/gif";
  if (h.toString("ascii", 0, 5) === "%PDF-") return "application/pdf";
  if (h.toString("ascii", 0, 4) === "OggS") return "audio/ogg";
  if (h.toString("hex", 0, 4) === "1a45dfa3") return typeHint === "audio" ? "audio/webm" : "video/webm";
  if (h.toString("ascii", 4, 8) === "ftyp") {
    const brand = h.toString("ascii", 8, 12).toLowerCase();
    if (brand === "qt  ") return "video/quicktime";
    if (brand.startsWith("3gp")) return "video/3gpp";
    return typeHint === "audio" ? "audio/mp4" : "video/mp4";
  }
  if (h.toString("ascii", 0, 3) === "ID3" || (h[0] === 0xff && (h[1] & 0xe0) === 0xe0)) return "audio/mpeg";
  if (h.toString("hex", 0, 4) === "504b0304") {
    const byName = mimeFromFilename(fileName, typeHint);
    if (byName) return byName;
    return "application/zip";
  }
  if (h.toString("hex", 0, 8) === "d0cf11e0a1b11ae1") {
    const byName = mimeFromFilename(fileName, typeHint);
    return byName || "application/msword";
  }
  return "";
}
function normalizeMime(mime, buffer, fileName, typeHint) {
  const normalized = canonicalMimeAlias(mime);
  if (validMime(normalized)) return normalized;
  const sniffed = sniffMime(buffer, fileName, typeHint);
  if (validMime(sniffed)) return sniffed;
  const byName = mimeFromFilename(fileName, typeHint);
  return validMime(byName) ? byName : "";
}
function validMagic(buffer, mime) {
  const m = canonicalMimeAlias(mime);
  const h = buffer.subarray(0, 16);
  if (m === "image/jpeg") return h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff;
  if (m === "image/png") return h.toString("hex", 0, 8) === "89504e470d0a1a0a";
  if (m === "image/webp") return h.toString("ascii", 0, 4) === "RIFF" && h.toString("ascii", 8, 12) === "WEBP";
  if (m === "audio/wav") return h.toString("ascii", 0, 4) === "RIFF" && h.toString("ascii", 8, 12) === "WAVE";
  if (m === "image/gif") return h.toString("ascii", 0, 6) === "GIF87a" || h.toString("ascii", 0, 6) === "GIF89a";
  if (m === "application/pdf") return h.toString("ascii", 0, 5) === "%PDF-";
  if (m === "audio/ogg") return h.toString("ascii", 0, 4) === "OggS";
  if (m === "video/webm" || m === "audio/webm") return h.toString("hex", 0, 4) === "1a45dfa3";
  if (m === "video/mp4" || m === "audio/mp4" || m === "video/quicktime" || m === "video/3gpp") {
    return h.toString("ascii", 4, 8) === "ftyp" || h.toString("ascii", 4, 8) === "moov" || h.toString("ascii", 4, 8) === "mdat";
  }
  if (m === "application/zip" || m.includes("openxmlformats-officedocument")) {
    return h.toString("hex", 0, 4) === "504b0304" || h.toString("hex", 0, 4) === "504b0506";
  }
  if (m === "application/msword" || m === "application/vnd.ms-excel") {
    return h.toString("hex", 0, 8) === "d0cf11e0a1b11ae1" || h.toString("ascii", 0, 5) === "{\\rtf";
  }
  if (m === "text/plain") {
    return !h.includes(0x00);
  }
  return validMime(m);
}
async function ensureBucket() {
  if (!supabase) throw new Error("Supabase sozlanmagan");
  if (bucketVerifiedThisProcess) return;
  const current = await supabase.storage.getBucket(BUCKET);
  if (current.error) {
    const created = await supabase.storage.createBucket(BUCKET, {
      public: false,
      fileSizeLimit: MAX_BYTES,
      allowedMimeTypes: ALLOWED_MIME_TYPES,
    });
    if (created.error && !/already exists|duplicate/i.test(created.error.message || "")) throw created.error;
    bucketVerifiedThisProcess = true;
    return;
  }
  // Ensure existing production buckets also permit video/* and audio/* up to 20MB.
  const existingTypes = Array.isArray(current.data?.allowed_mime_types) ? current.data.allowed_mime_types : [];
  const existingLimit = Number(current.data?.file_size_limit || 0);
  const missingTypes = ALLOWED_MIME_TYPES.some(t => !existingTypes.includes(t));
  if (missingTypes || (existingLimit > 0 && existingLimit < MAX_BYTES)) {
    try {
      await supabase.storage.updateBucket(BUCKET, {
        public: false,
        fileSizeLimit: MAX_BYTES,
        allowedMimeTypes: ALLOWED_MIME_TYPES,
      });
    } catch (e) {
      console.warn("[Chat media] bucket update skipped:", e?.message || e);
    }
  }
  bucketVerifiedThisProcess = true;
}
function signPath(path, fileName) {
  const exp = Date.now() + TOKEN_TTL;
  const body = Buffer.from(JSON.stringify({ path, exp, ...(fileName ? { fileName } : {}) })).toString("base64url");
  const sig = crypto.createHmac("sha256", SIGNING_SECRET).update(body).digest("base64url");
  return `${body}.${sig}`;
}
function verifyPath(token) {
  if (!token || !SIGNING_SECRET) return null;
  try {
    const [body, sig] = String(token).split(".");
    const expected = crypto.createHmac("sha256", SIGNING_SECRET).update(body).digest("base64url");
    if (!safeEqual(sig, expected)) return null;
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (!p.path || Number(p.exp) <= Date.now()) return null;
    return p;
  } catch { return null; }
}
function verifyPathForRefresh(token) {
  if (!token || !SIGNING_SECRET) return null;
  try {
    const [body, sig] = String(token).split(".");
    if (!body || !sig) return null;
    const expected = crypto.createHmac("sha256", SIGNING_SECRET).update(body).digest("base64url");
    if (!safeEqual(sig, expected)) return null;
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    const match = String(payload.path || "").match(/^messages\/(-?\d+)\/.+$/);
    if (!match) return null;
    const telegramId = Number(match[1]);
    if (!Number.isSafeInteger(telegramId)) return null;
    return { ...payload, telegramId };
  } catch { return null; }
}

function inferChatTypeFromMime(mimeType, explicitType) {
  if (explicitType === "video_note") return "video_note";
  const m = canonicalMimeAlias(mimeType);
  if (m.startsWith("image/")) return "image";
  if (m.startsWith("video/")) return "video";
  if (m.startsWith("audio/")) return "audio";
  if (explicitType && ["image", "video", "video_note", "audio", "file"].includes(explicitType)) return explicitType;
  return "file";
}
async function persistInlineChatMedia({ telegramId, type, mediaUrl, fileName }) {
  const raw = String(mediaUrl || "");
  if (!raw.startsWith("data:")) return { mediaUrl: raw, mediaPath: null, fileName: fileName || null };
  const match = raw.match(/^data:([^;]+)(?:;[^;,]+)*;base64,(.+)$/i);
  if (!match) throw new Error("Chat media data URL noto‘g‘ri");
  const buffer = decodeData(raw);
  const safeName = String(fileName || "file").replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80) || "file";
  const mimeType = normalizeMime(match[1], buffer, safeName, type);
  if (!mimeType) throw new Error("Bu fayl turi qo‘llab-quvvatlanmaydi");
  if (!validMagic(buffer, mimeType)) throw new Error("Fayl formati noto‘g‘ri");
  const id = Number.isSafeInteger(Number(telegramId)) ? Number(telegramId) : 0;
  const path = `messages/${id}/${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${extFor(mimeType, safeName)}`;
  await retryMediaOperation("r2_upload_inline_chat_media", () => uploadR2Media(BUCKET, path, buffer, { contentType: mimeType, cacheControl: "private, no-store" }), { bucket: BUCKET, byteLength: buffer.length, mimeType });
  const token = signPath(path, safeName);
  const telegramMediaUrl = createPrivateReadUrl(BUCKET, path, 3600);
  const resolvedType = inferChatTypeFromMime(mimeType, String(type || ""));
  return { mediaUrl: `/api/chat/media-file/${token}`, telegramMediaUrl, mediaPath: path, fileName: safeName, mimeType, type: resolvedType };
}
globalThis.__GULI_CHAT_PERSIST_MEDIA__ = persistInlineChatMedia;
async function persistTelegramChatMedia({ telegramId, fileId, fileName, type, mimeHint }) {
  if (!BOT_TOKEN || !fileId) return null;
  const requestId = crypto.randomBytes(8).toString("hex");
  const fileRes = await fetchMediaWithRetry(`https://api.telegram.org/bot${BOT_TOKEN}/getFile?file_id=${encodeURIComponent(fileId)}`, "telegram_get_file");
  const fileJson = await fileRes.json().catch(() => null);
  if (!fileRes.ok || !fileJson?.ok || !fileJson?.result?.file_path) {
    throw new Error(fileJson?.description || "Telegram fayl yo'li olinmadi");
  }
  const mediaResp = await fetchMediaWithRetry(`https://api.telegram.org/file/bot${BOT_TOKEN}/${fileJson.result.file_path}`, "telegram_download_media");
  if (!mediaResp.ok) throw new Error("Telegramdan media yuklab olinmadi");
  const buffer = Buffer.from(await mediaResp.arrayBuffer());
  if (!buffer.length || buffer.length > MAX_BYTES) throw new Error("Telegram media hajmi 20 MB dan oshdi");
  const safeName = String(fileName || fileJson.result.file_path.split("/").pop() || "telegram-media").replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80) || "telegram-media";
  const headerMime = String(mediaResp.headers.get("content-type") || "").toLowerCase().split(";")[0].trim();
  const candidateMime = (headerMime && headerMime !== "application/octet-stream")
    ? headerMime
    : (mimeHint || mimeFromFilename(fileJson.result.file_path, type) || mimeFromFilename(safeName, type) || "");
  const mimeType = normalizeMime(candidateMime, buffer, safeName, type);
  if (!mimeType) throw new Error("Telegram media turi qo'llab-quvvatlanmaydi");
  if (!validMagic(buffer, mimeType)) throw new Error("Telegram media formati noto'g'ri");
  const id = Number.isSafeInteger(Number(telegramId)) ? Number(telegramId) : 0;
  const path = `messages/${id}/telegram-${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${extFor(mimeType, safeName)}`;
  await retryMediaOperation("r2_upload_telegram_media", () => uploadR2Media(BUCKET, path, buffer, { contentType: mimeType, cacheControl: "private, no-store" }), { requestId, bucket: BUCKET, byteLength: buffer.length, mimeType });
  const token = signPath(path, safeName);
  console.info("[Chat media] Telegram attachment persisted", { requestId, bucket: BUCKET, objectPath: path, byteLength: buffer.length, mimeType });
  return { mediaUrl: `/api/chat/media-file/${token}`, mediaPath: path, fileName: safeName, mimeType, type: inferChatTypeFromMime(mimeType, String(type || "")) };
}
globalThis.__GULI_CHAT_PERSIST_TELEGRAM_MEDIA__ = persistTelegramChatMedia;

const { install } = require('./routeRegistry.js');
install("post", "/api/chat/media-refresh", async (req, res) => {
  try {
    if (!supabase) return res.status(503).json({ success: false, message: "Chat bazasi sozlanmagan" });
    const messageId = String(req.body?.messageId || "").trim();
    const mediaUrl = String(req.body?.mediaUrl || "").trim();
    if (!messageId || !mediaUrl) return res.status(400).json({ success: false, message: "Media xabari aniqlanmadi" });

    const { data: row, error } = await supabase
      .from("chat_messages")
      .select("id,telegram_id,metadata")
      .eq("id", messageId)
      .maybeSingle();
    if (error || !row) return res.status(404).json({ success: false, message: "Chat xabari topilmadi" });
    const metadata = row.metadata && typeof row.metadata === "object" ? row.metadata : {};
    const telegramId = Number(row.telegram_id);
    if (!authorized(req, telegramId)) return res.status(401).json({ success: false, message: "Chat sessiyasi tasdiqlanmadi" });

    const legacyMatch = mediaUrl.match(/\/api\/chat\/media\/([^/?#]+)/);
    if (legacyMatch) {
      const fileId = decodeURIComponent(legacyMatch[1]);
      const storedFileId = String(metadata.file_id || metadata.fileId || "");
      if (!fileId || storedFileId !== fileId) return res.status(404).json({ success: false, message: "Eski media xabarga mos kelmadi" });

      const existingPath = String(metadata.mediaPath || metadata.media_path || "");
      const existingUrl = String(metadata.mediaUrl || metadata.media_url || "");
      if (existingPath.startsWith("messages/" + telegramId + "/") && existingUrl.includes("/api/chat/media-file/")) {
        return res.json({ success: true, data: { mediaUrl: "/api/chat/media-file/" + signPath(existingPath, metadata.fileName || metadata.file_name), type: metadata.type, fileName: metadata.fileName || metadata.file_name, mimeType: metadata.mimeType || metadata.mime_type } });
      }

      if (typeof globalThis.__GULI_CHAT_PERSIST_TELEGRAM_MEDIA__ !== "function") {
        return res.status(503).json({ success: false, message: "Telegram media tiklash xizmati tayyor emas" });
      }
      const stored = await globalThis.__GULI_CHAT_PERSIST_TELEGRAM_MEDIA__({
        telegramId,
        fileId,
        fileName: metadata.fileName || metadata.file_name || (String(metadata.type) === "video" ? "video.mp4" : "photo.jpg"),
        type: metadata.type || "image",
        mimeHint: metadata.mimeType || metadata.mime_type || "",
      });
      if (!stored?.mediaUrl || !stored?.mediaPath) return res.status(502).json({ success: false, message: "Telegram media qayta tiklanmadi" });
      const nextMetadata = {
        ...metadata,
        mediaUrl: stored.mediaUrl,
        mediaPath: stored.mediaPath,
        fileName: stored.fileName || metadata.fileName || metadata.file_name,
        mimeType: stored.mimeType || metadata.mimeType || metadata.mime_type,
        type: stored.type || metadata.type,
      };
      const { error: updateError } = await supabase.from("chat_messages").update({ metadata: nextMetadata }).eq("id", messageId);
      if (updateError) console.warn("[Chat media refresh] legacy media copied to R2 but metadata update failed", { messageId, error: updateError.message });
      console.info("[Chat media refresh] legacy Telegram media restored", { messageId, telegramId, mediaPath: stored.mediaPath });
      return res.json({ success: true, data: { mediaUrl: stored.mediaUrl, type: stored.type, fileName: stored.fileName, mimeType: stored.mimeType } });
    }

    const signedMatch = mediaUrl.match(/\/api\/chat\/media-file\/([^/?#]+)/);
    if (!signedMatch) return res.status(400).json({ success: false, message: "Media havolasi formati tanilmadi" });
    const token = decodeURIComponent(signedMatch[1]);
    const parsed = verifyPathForRefresh(token);
    if (!parsed?.path || Number(parsed.telegramId) !== telegramId) {
      return res.status(403).json({ success: false, message: "Media xabari ushbu chatga tegishli emas" });
    }
    const rowUrl = String(metadata.mediaUrl || metadata.media_url || "");
    const rowPath = String(metadata.mediaPath || metadata.media_path || "");
    if (rowPath !== parsed.path && !rowUrl.includes("/api/chat/media-file/" + token)) {
      return res.status(403).json({ success: false, message: "Media havolasi xabar bilan mos kelmadi" });
    }
    const refreshedUrl = "/api/chat/media-file/" + signPath(parsed.path, parsed.fileName || metadata.fileName || metadata.file_name);
    const refreshedMetadata = { ...metadata, mediaUrl: refreshedUrl, mediaPath: rowPath || parsed.path };
    const { error: refreshUpdateError } = await supabase.from("chat_messages").update({ metadata: refreshedMetadata }).eq("id", messageId);
    if (refreshUpdateError) console.warn("[Chat media refresh] renewed URL but metadata update failed", { messageId, error: refreshUpdateError.message });
    return res.json({
      success: true,
      data: {
        mediaUrl: refreshedUrl,
        type: metadata.type,
        fileName: parsed.fileName || metadata.fileName || metadata.file_name,
        mimeType: metadata.mimeType || metadata.mime_type,
      },
    });
  } catch (error) {
    console.error("[Chat media refresh] failed", { errorName: error?.name || "Error", message: String(error?.message || error).slice(0, 200) });
    return res.status(500).json({ success: false, message: "Eski media havolasini tiklashda xatolik" });
  }
});
install("post", "/api/chat/media-upload", async (req, res) => {
  const requestId = crypto.randomBytes(8).toString("hex");
  let stage = "authorize";
  let safeName = "file";
  let mimeType = "";
  let byteLength = 0;
  let objectPath = "";
  try {
    let id = Number(req.body?.telegram_id);
    const isAdmin = admin(req);
    if (!Number.isSafeInteger(id)) {
      const guest = String(req.headers["x-guli-guest-token"] || "");
      const gp = guest.split(".");
      if (gp.length === 2) { try { const p = JSON.parse(Buffer.from(gp[0], "base64url").toString("utf8")); if (Number.isSafeInteger(Number(p.guestId))) id = Number(p.guestId); } catch {} }
      else if (gp.length === 3 && Number.isSafeInteger(Number(gp[0]))) id = Number(gp[0]);
      if (!Number.isSafeInteger(id)) { const tg = telegramUser(String(req.headers["x-telegram-init-data"] || "")); if (tg) id = tg; }
      const jwt = customCustomer(req);
      if (!Number.isSafeInteger(id) && jwt && Number.isSafeInteger(Number(jwt.telegram_id))) id = Number(jwt.telegram_id);
      if (!Number.isSafeInteger(id) && isAdmin) id = 0;
    }
    if ((!Number.isSafeInteger(id) || !authorized(req, id)) && !isAdmin) {
      console.warn("Chat media upload unauthorized", { requestId, stage, hasAuthorization: Boolean(req.headers.authorization), hasTelegramInitData: Boolean(req.headers["x-telegram-init-data"]) });
      return res.status(401).json({ success: false, code: "CHAT_MEDIA_UNAUTHORIZED", requestId, message: "Chat sessiyasi tasdiqlanmadi" });
    }
    safeName = String(req.body?.fileName || "file").replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80) || "file";
    const reqType = String(req.body?.type || "");
    stage = "decode";
    const buffer = decodeData(req.body?.data);
    byteLength = buffer.length;
    stage = "validate";
    const rawMime = String(req.body?.mimeType || req.body?.mime_type || "");
    mimeType = normalizeMime(rawMime, buffer, safeName, reqType);
    if (!mimeType) return res.status(400).json({ success: false, message: "Bu fayl turi qo‘llab-quvvatlanmaydi", code: "CHAT_MEDIA_UNSUPPORTED_TYPE", requestId });
    if (!validMagic(buffer, mimeType)) return res.status(400).json({ success: false, message: "Fayl formati noto‘g‘ri", code: "CHAT_MEDIA_INVALID_FILE", requestId });
    objectPath = `messages/${id}/${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${extFor(mimeType, safeName)}`;
    stage = "r2_upload";
    await uploadR2Media(BUCKET, objectPath, buffer, { contentType: mimeType, cacheControl: "private, no-store" });
    stage = "sign_private_urls";
    const token = signPath(objectPath, safeName);
    const telegramMediaUrl = createPrivateReadUrl(BUCKET, objectPath, 3600);
    const resolvedType = inferChatTypeFromMime(mimeType, reqType);
    console.info("Chat media upload complete", { requestId, stage: "complete", bucket: BUCKET, objectPath, byteLength, mimeType });
    return res.json({ success: true, requestId, data: { mediaUrl: `/api/chat/media-file/${token}`, telegramMediaUrl, mediaPath: objectPath, fileName: safeName, type: resolvedType, mimeType } });
  } catch (e) {
    const rawMessage = String(e?.message || "Faylni saqlashda xatolik");
    const isTooLarge = /20 MB|hajmi/i.test(rawMessage);
    const isR2Failure = stage === "r2_upload" || stage === "sign_private_urls";
    const status = isTooLarge ? 413 : (isR2Failure ? 502 : 500);
    const code = isTooLarge
      ? "CHAT_MEDIA_TOO_LARGE"
      : (isR2Failure ? "CHAT_MEDIA_R2_UPLOAD_FAILED" : "CHAT_MEDIA_UPLOAD_FAILED");
    // Do not expose provider response details to chat clients. The bounded
    // S3 error code/message/request IDs remain in server logs for diagnosis.
    const clientMessage = isTooLarge
      ? "Fayl hajmi 20 MB dan oshmasligi kerak"
      : (isR2Failure ? "R2 media saqlash xizmati vaqtincha xatolik qaytardi" : "Faylni saqlashda xatolik");
    console.error("Chat media upload error", {
      requestId, stage, bucket: BUCKET, objectPath: objectPath || undefined,
      fileName: safeName, byteLength, mimeType: mimeType || undefined,
      status, code, errorName: e?.name || "Error", message: rawMessage,
      ...(e?.r2Diagnostic && typeof e.r2Diagnostic === "object" ? { r2Diagnostic: e.r2Diagnostic } : {}),
    });
    return res.status(status).json({
      success: false,
      code,
      requestId,
      message: clientMessage,
    });
  }
});
install("get", "/api/chat/media-file/:token", async (req, res) => {
  try {
    const parsed = verifyPath(req.params.token);
    if (!parsed?.path) return res.status(404).json({ success: false, message: "Fayl havolasi eskirgan yoki yaroqsiz" });
    const forceDownload = req.query?.download === "1" || req.query?.download === "true";
    const downloadName = String(req.query?.name || parsed.fileName || parsed.path.split("/").pop() || "guli-chat-file").replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    try {
      // New chat attachments live in the private Cloudflare R2 bucket.
      const storage = getR2Storage(BUCKET);
      await storage.headObject(BUCKET + "/" + parsed.path);
      const signedUrl = createPrivateReadUrl(BUCKET, parsed.path, 3600);
      if (forceDownload) res.setHeader("Content-Disposition", `attachment; filename="${downloadName}"`);
      return res.redirect(302, signedUrl);
    } catch (r2Error) {
      // Backward compatibility: older messages may still point to Supabase Storage.
      await ensureBucket();
      const signedOpts = forceDownload ? { download: downloadName } : undefined;
      const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(parsed.path, 3600, signedOpts);
      if (error || !data?.signedUrl) {
        console.error("Chat media not found in R2 or legacy Supabase:", r2Error?.message || r2Error);
        return res.status(404).json({ success: false, message: "Fayl Storage'da topilmadi" });
      }
      return res.redirect(302, data.signedUrl);
    }
  } catch (e) {
    console.error("Chat media proxy error:", e);
    return res.status(500).json({ success: false, message: "Faylni ochishda xatolik" });
  }
});