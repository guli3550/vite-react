// Bridges canonical customer JWT identities into the legacy numeric chat key.
// Loaded before chatMediaStorageRuntime.js and chatRealtimePatch.js.
const crypto = require("crypto");
const express = require("express");
const { verifyAccessToken } = require("./guliCustomAuth.js");
const { resolveChatIdentity } = require("./chatIdentityResolver.js");
const routeRegistry = require("./routeRegistry.js");

const SIGNING_SECRET = String(process.env.ADMIN_SECRET || process.env.TELEGRAM_BOT_TOKEN || "").trim();

function makeInternalLinkedToken(id) {
  if (!SIGNING_SECRET || !Number.isSafeInteger(Number(id))) return "";
  const exp = Date.now() + 5 * 60 * 1000;
  const body = `linked.${Number(id)}.${exp}`;
  const sig = crypto.createHmac("sha256", SIGNING_SECRET).update(body).digest("base64url");
  return `${body}.${sig}`;
}

function addVerifiedJwtBridge(req) {
  const authorization = String(req.headers.authorization || "").trim();
  if (!authorization.startsWith("Bearer ")) return null;
  try {
    const claims = verifyAccessToken(authorization.slice(7).trim());
    if (!claims) return null;
    const identity = resolveChatIdentity({ headers: { authorization } });
    if (!identity?.verified || !Number.isSafeInteger(Number(identity.telegramId))) return null;
    return { ...identity, claims };
  } catch {
    return null;
  }
}

function applyInternalBridge(req, identity) {
  if (!identity) return;
  req.body = req.body && typeof req.body === "object" ? req.body : {};
  req.body.telegram_id = Number(identity.telegramId);
  const token = makeInternalLinkedToken(identity.telegramId);
  if (token) req.headers["x-guli-linked-token"] = token;
}

// The media route's legacy authorization helper understands Telegram,
// linked and guest tokens but predates canonical JWT-only browser accounts.
// Add a short-lived, server-signed linked token only after verifying the JWT.
const originalInstall = routeRegistry.install;
routeRegistry.install = function installWithCustomerJwtBridge(method, path, ...handlers) {
  if (method === "post" && path === "/api/chat/media-upload") {
    const bridge = (req, res, next) => {
      const identity = addVerifiedJwtBridge(req);
      if (identity) applyInternalBridge(req, identity);
      return next();
    };
    return originalInstall.call(this, method, path, bridge, ...handlers);
  }
  return originalInstall.call(this, method, path, ...handlers);
};

// History and SSE routes use a legacy linked-token check. Bridge a valid
// customer JWT into that check for this request only; no client can mint it.
const originalGet = express.application.get;
express.application.get = function getWithCustomerJwtBridge(routePath, ...handlers) {
  if (routePath === "/api/chat/messages/:telegram_id" || routePath === "/api/chat/stream/:telegram_id") {
    const bridge = (req, res, next) => {
      const identity = addVerifiedJwtBridge(req);
      if (identity && (String(req.params.telegram_id) === String(identity.telegramId) || String(req.params.telegram_id) === String(identity.userId || ""))) {
        // Browser clients address the conversation with the canonical UUID;
        // the legacy BIGINT chat table is queried with its stable numeric alias.
        req.params.telegram_id = String(identity.telegramId);
        const token = makeInternalLinkedToken(identity.telegramId);
        if (token) req.headers["x-guli-linked-token"] = token;
      }
      return next();
    };
    return originalGet.call(this, routePath, bridge, ...handlers);
  }
  return originalGet.call(this, routePath, ...handlers);
};

console.info("[GULI Chat] canonical registered-customer identity bridge loaded.");
