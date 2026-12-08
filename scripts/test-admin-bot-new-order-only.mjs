import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../backend/telegramAdminBotProduction.js', import.meta.url), 'utf8');
const packageJson = JSON.parse(await readFile(new URL('../backend/package.json', import.meta.url), 'utf8'));

const syncStart = source.indexOf('async function sync(){');
const syncEnd = source.indexOf('async function syncWithBackoff(){', syncStart);
assert.ok(syncStart >= 0 && syncEnd > syncStart, 'admin sync worker must exist');
const sync = source.slice(syncStart, syncEnd);
assert.match(sync, /admin-new-order:/, 'admin notifications must use one stable event key per order');
assert.match(sync, /orderCursorAt/, 'new-order scan must use a cursor');
assert.doesNotMatch(sync, /updateControl|replaceAlbum|editMessageCaption|editMessageText/, 'admin sync must never edit an existing order notification');
assert.doesNotMatch(sync, /order_update/, 'status/payment changes must not create admin order events');

const sendStart = source.indexOf('async function sendAlbum(');
const sendEnd = source.indexOf('async function replaceAlbum(', sendStart);
assert.ok(sendStart >= 0 && sendEnd > sendStart, 'single-message sender must exist');
const sender = source.slice(sendStart, sendEnd);
assert.match(sender, /existing\(o,chat\)/, 'sender must reuse a previously saved message');
assert.match(sender, /sendPhoto/);
assert.match(sender, /sendMessage/);
assert.doesNotMatch(sender, /sendMediaGroup/, 'one order must not fan out into an album of separate messages');

const callbackStart = source.indexOf('async function callback(');
const callbackEnd = source.indexOf('function aiRedact(', callbackStart);
assert.ok(callbackStart >= 0 && callbackEnd > callbackStart, 'payment callback must exist');
const callback = source.slice(callbackStart, callbackEnd);
assert.doesNotMatch(callback, /updateControl|replaceAlbum/, 'payment decisions must not edit the admin-bot order notification');\nassert.match(callback, /updateCustomer\(r\.data\)/, 'customer-facing order message remains separate from the admin bot');

assert.match(source, /timeout:25/, 'admin bot updates must use Telegram long polling');
assert.match(source, /syncNextAt=Date\.now\(\)\+30000/, 'order scan must be throttled to 30 seconds');
assert.match(packageJson.scripts.start, /telegramAdminBotProduction\.js/);
for (const inactive of ['telegramAdminBotNotificationPatch.js', 'telegramAdminBotFinalPatch.js', 'telegramAdminBotConsolidatedPatch.js', 'telegramAdminBotSingleMessagePatch.js']) {
  assert.doesNotMatch(packageJson.scripts.start, new RegExp(inactive.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), `${inactive} must not be separately preloaded`);
}

console.log('PASS: one immutable admin-bot notification per new order; no status edits; throttled Supabase scan and Telegram long polling.');
