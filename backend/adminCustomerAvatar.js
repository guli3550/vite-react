"use strict";

// Canonical admin customer avatar lookup.
//
// Source of truth: users.telegram_photo_url first, customers.telegram_photo_url
// as a fallback. Only Cloudflare R2 avatar URLs are ever returned; every other
// URL (t.me userpics, Supabase Storage, signed Telegram proxy links, ...) maps to
// null. The admin request path never calls the Telegram API.

const R2_AVATAR_URL_RE = /^https:\/\/(?:media\.gulii\.uz|pub-[a-z0-9-]+\.r2\.dev)\/avatars\//i;
const LOOKUP_CHUNK_SIZE = 200;
const ENRICH_TIMEOUT_MS = 3000;

function toR2AvatarUrl(value) {
  const url = String(value ?? "").trim();
  return R2_AVATAR_URL_RE.test(url) ? url : null;
}

function normalizeTelegramIds(ids) {
  const unique = new Set();
  for (const raw of Array.isArray(ids) ? ids : []) {
    if (raw === null || raw === undefined || raw === "") continue;
    const id = Number(raw);
    if (Number.isSafeInteger(id) && id > 0) unique.add(id);
  }
  return [...unique];
}

async function fetchAvatarRows(supabase, table, ids) {
  const rows = [];
  for (let i = 0; i < ids.length; i += LOOKUP_CHUNK_SIZE) {
    const chunk = ids.slice(i, i + LOOKUP_CHUNK_SIZE);
    try {
      const { data, error } = await supabase
        .from(table)
        .select("telegram_id,telegram_photo_url")
        .in("telegram_id", chunk);
      if (error) {
        console.warn(`[adminCustomerAvatar] ${table} lookup skipped:`, error.message);
        continue;
      }
      if (Array.isArray(data)) rows.push(...data);
    } catch (error) {
      console.warn(`[adminCustomerAvatar] ${table} lookup skipped:`, error?.message || error);
    }
  }
  return rows;
}

// One query per table (chunked only above LOOKUP_CHUNK_SIZE ids) -> { "<telegram_id>": url|null }.
async function getCustomerAvatarMap(supabase, telegramIds) {
  const ids = normalizeTelegramIds(telegramIds);
  const map = {};
  for (const id of ids) map[String(id)] = null;
  if (!supabase || !ids.length) return map;

  const [userRows, customerRows] = await Promise.all([
    fetchAvatarRows(supabase, "users", ids),
    fetchAvatarRows(supabase, "customers", ids),
  ]);
  // Fallback first, canonical users row last so it wins.
  for (const row of customerRows) {
    const url = toR2AvatarUrl(row?.telegram_photo_url);
    if (url && row?.telegram_id != null) map[String(row.telegram_id)] = url;
  }
  for (const row of userRows) {
    const url = toR2AvatarUrl(row?.telegram_photo_url);
    if (url && row?.telegram_id != null) map[String(row.telegram_id)] = url;
  }
  return map;
}

function collectTelegramIds(rows) {
  return normalizeTelegramIds((Array.isArray(rows) ? rows : []).map((row) => row?.telegram_id));
}

function applyAvatar(row, map, { legacyPhotoUrl = false } = {}) {
  if (!row || typeof row !== "object") return row;
  const key = row.telegram_id != null ? String(Number(row.telegram_id)) : "";
  const url = (key && map[key]) || null;
  row.avatar_url = url;
  row.customer_photo_url = url;
  if (legacyPhotoUrl) row.photo_url = url;
  return row;
}

// Mutates the JSON body of an admin API response. Existing fields are kept.
async function enrichAdminPayload(kind, body, supabase) {
  if (!body || body.success !== true) return body;
  let rows = [];
  if (kind === "orders" && Array.isArray(body.data)) rows = body.data;
  else if (kind === "order" && body.data && typeof body.data === "object") rows = [body.data];
  else if (kind === "dashboard" && Array.isArray(body.data?.recentOrders)) rows = body.data.recentOrders;
  else if (kind === "users" && Array.isArray(body.data)) rows = body.data.filter((row) => row?.telegram_id != null);
  if (!rows.length) return body;

  const ids = collectTelegramIds(rows);
  const map = await getCustomerAvatarMap(supabase, ids);
  for (const row of rows) applyAvatar(row, map, { legacyPhotoUrl: kind === "users" });
  if (kind === "orders" || kind === "dashboard") {
    // Orders without any Telegram identity must still expose the field.
    return body;
  }
  return body;
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("avatar enrichment timeout")), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// Express middleware: wraps res.json so the admin response gets avatar_url.
// An enrichment failure never changes or blocks the original response.
function createAvatarEnrichMiddleware(kind, getSupabase) {
  return function adminAvatarEnrich(req, res, next) {
    const originalJson = res.json.bind(res);
    res.json = function enrichedJson(body) {
      res.json = originalJson;
      if (!body || body.success !== true || Number(res.statusCode) >= 400) return originalJson(body);
      Promise.resolve()
        .then(() => withTimeout(enrichAdminPayload(kind, body, getSupabase()), ENRICH_TIMEOUT_MS))
        .catch((error) => console.warn("[adminCustomerAvatar] enrichment skipped:", error?.message || error))
        .then(() => {
          if (!res.headersSent) originalJson(body);
        });
      return res;
    };
    next();
  };
}

module.exports = {
  R2_AVATAR_URL_RE,
  toR2AvatarUrl,
  normalizeTelegramIds,
  getCustomerAvatarMap,
  enrichAdminPayload,
  createAvatarEnrichMiddleware,
};
