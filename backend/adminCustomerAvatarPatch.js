"use strict";

// Adds the canonical R2 customer avatar (avatar_url) to the admin API responses:
//   GET /api/admin/orders, GET|PUT /api/admin/orders/:id, GET /api/admin/dashboard
//   (recentOrders) and GET /api/admin/users.
// Existing response fields are kept. Telegram is never called from these routes.
const { createClient } = require("@supabase/supabase-js");
const { install } = require("./routeRegistry.js");
const { createAvatarEnrichMiddleware } = require("./adminCustomerAvatar.js");

function cleanEnv(value) {
  return String(value || "").trim().replace(/^['"]|['"]$/g, "");
}

let client = null;
function getSupabase() {
  if (client) return client;
  const url = cleanEnv(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL);
  const key = cleanEnv(
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    process.env.SUPABASE_KEY
  );
  if (!url || !key) return null;
  client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

install("get", "/api/admin/orders", createAvatarEnrichMiddleware("orders", getSupabase));
install("get", "/api/admin/orders/:id", createAvatarEnrichMiddleware("order", getSupabase));
install("put", "/api/admin/orders/:id", createAvatarEnrichMiddleware("order", getSupabase));
install("get", "/api/admin/dashboard", createAvatarEnrichMiddleware("dashboard", getSupabase));
install("get", "/api/admin/users", createAvatarEnrichMiddleware("users", getSupabase));

module.exports = {};
