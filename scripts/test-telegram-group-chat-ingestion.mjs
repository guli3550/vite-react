const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const bridge = fs.readFileSync(path.join(__dirname, "../backend/telegramChatBridgePatch.js"), "utf8");
const publisher = fs.readFileSync(path.join(__dirname, "../backend/telegramProductPublisherRuntime.js"), "utf8");

const webhookStart = bridge.indexOf("telegramChatBridgeWebhook");
const guardAt = bridge.indexOf('String(message?.chat?.type || "").toLowerCase() !== "private"', webhookStart);
const profileAt = bridge.indexOf("persistTelegramProfile(message)", webhookStart);
const messageAt = bridge.indexOf("persistTelegramMessage(message)", webhookStart);

assert.ok(webhookStart >= 0, "Telegram chat bridge webhook wrapper exists");
assert.ok(guardAt > webhookStart, "private-chat-only guard exists");
assert.ok(profileAt > guardAt, "group guard runs before Telegram profile persistence");
assert.ok(messageAt > guardAt, "group guard runs before chat message persistence");
assert.match(bridge.slice(guardAt, profileAt), /return handler\(req, res, next\)/, "non-private messages pass through without CRM ingestion");

// Channel/group registration and product publishing remain separate from customer chat ingestion.
assert.match(publisher, /update\.channel_post\?\.chat/, "channel posts remain recognized by publisher registry");
assert.match(publisher, /registerTelegramChat\(messageChat, "member"\)/, "channel/group registration remains available");
console.log("PASS: only private Telegram bot messages can be persisted into customer chat; channel publishing registration is preserved");
