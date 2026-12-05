import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  toR2AvatarUrl,
  normalizeTelegramIds,
  getCustomerAvatarMap,
  enrichAdminPayload,
  createAvatarEnrichMiddleware,
} = require("../backend/adminCustomerAvatar.js");

const R2_A = "https://media.gulii.uz/avatars/111/aaaaaaaaaaaaaaaaaaaa.webp";
const R2_B = "https://pub-abc123.r2.dev/avatars/222/bbbbbbbbbbbbbbbbbbbb.webp";
const R2_C = "https://media.gulii.uz/avatars/333/cccccccccccccccccccc.webp";

function fakeSupabase({ users = [], customers = [], failTable = "" } = {}) {
  const calls = [];
  return {
    calls,
    from(table) {
      return {
        select() {
          return {
            in(_column, ids) {
              calls.push({ table, ids });
              if (failTable === table) return Promise.resolve({ data: null, error: { message: "boom" } });
              const source = table === "users" ? users : customers;
              return Promise.resolve({ data: source.filter((row) => ids.includes(row.telegram_id)), error: null });
            },
          };
        },
      };
    },
  };
}

test("toR2AvatarUrl accepts only R2 avatar URLs", () => {
  assert.equal(toR2AvatarUrl(R2_A), R2_A);
  assert.equal(toR2AvatarUrl(R2_B), R2_B);
  assert.equal(toR2AvatarUrl("https://t.me/i/userpic/320/abc.jpg"), null);
  assert.equal(toR2AvatarUrl("https://abc.supabase.co/storage/v1/object/public/avatars/1.png"), null);
  assert.equal(toR2AvatarUrl("http://media.gulii.uz/avatars/1/a.webp"), null);
  assert.equal(toR2AvatarUrl("https://media.gulii.uz/product-images/1/a.webp"), null);
  assert.equal(toR2AvatarUrl("/api/admin/users/1/photo/abc?expires=1&signature=x"), null);
  assert.equal(toR2AvatarUrl(""), null);
  assert.equal(toR2AvatarUrl(null), null);
  assert.equal(toR2AvatarUrl(undefined), null);
});

test("normalizeTelegramIds dedupes and drops invalid ids", () => {
  assert.deepEqual(normalizeTelegramIds([1, "1", "2", 0, -5, null, undefined, "", "abc", 3.5]), [1, 2]);
  assert.deepEqual(normalizeTelegramIds(undefined), []);
});

test("avatar map: only R2 URLs pass, everything else is null", async () => {
  const supabase = fakeSupabase({
    users: [
      { telegram_id: 111, telegram_photo_url: R2_A },
      { telegram_id: 222, telegram_photo_url: "https://t.me/i/userpic/320/x.jpg" },
    ],
    customers: [{ telegram_id: 444, telegram_photo_url: "https://example.com/a.png" }],
  });
  const map = await getCustomerAvatarMap(supabase, [111, 222, 444, 555]);
  assert.deepEqual(map, { 111: R2_A, 222: null, 444: null, 555: null });
});

test("avatar map: users wins, customers is the fallback", async () => {
  const supabase = fakeSupabase({
    users: [{ telegram_id: 111, telegram_photo_url: R2_A }],
    customers: [
      { telegram_id: 111, telegram_photo_url: R2_C },
      { telegram_id: 222, telegram_photo_url: R2_B },
    ],
  });
  const map = await getCustomerAvatarMap(supabase, [111, 222]);
  assert.equal(map["111"], R2_A);
  assert.equal(map["222"], R2_B);
});

test("avatar map: one batched query per table, no N+1", async () => {
  const supabase = fakeSupabase();
  await getCustomerAvatarMap(supabase, [1, 2, 3, 4, 5, 5, "6"]);
  assert.equal(supabase.calls.length, 2);
  assert.deepEqual(supabase.calls.map((call) => call.table).sort(), ["customers", "users"]);
  assert.deepEqual(supabase.calls[0].ids, [1, 2, 3, 4, 5, 6]);
});

test("avatar map: no ids means no queries", async () => {
  const supabase = fakeSupabase();
  assert.deepEqual(await getCustomerAvatarMap(supabase, []), {});
  assert.equal(supabase.calls.length, 0);
});

test("avatar map: a failing table never throws and keeps the other source", async () => {
  const supabase = fakeSupabase({ failTable: "users", customers: [{ telegram_id: 7, telegram_photo_url: R2_A }] });
  const map = await getCustomerAvatarMap(supabase, [7, 8]);
  assert.deepEqual(map, { 7: R2_A, 8: null });
});

test("enrichAdminPayload: orders list gets avatar_url and keeps existing fields", async () => {
  const supabase = fakeSupabase({ users: [{ telegram_id: 111, telegram_photo_url: R2_A }] });
  const body = {
    success: true,
    data: [
      { id: 1, telegram_id: 111, first_name: "Ali", total: 10, customer_photo_url: null },
      { id: 2, telegram_id: null, first_name: "Vali" },
    ],
    pagination: { limit: 500 },
  };
  await enrichAdminPayload("orders", body, supabase);
  assert.equal(body.data[0].avatar_url, R2_A);
  assert.equal(body.data[0].customer_photo_url, R2_A);
  assert.equal(body.data[0].first_name, "Ali");
  assert.equal(body.data[0].total, 10);
  assert.equal(body.data[1].avatar_url, null);
  assert.deepEqual(body.pagination, { limit: 500 });
  assert.equal(supabase.calls.length, 2);
});

test("enrichAdminPayload: single order and dashboard recentOrders", async () => {
  const supabase = fakeSupabase({ customers: [{ telegram_id: 9, telegram_photo_url: R2_B }] });
  const single = { success: true, data: { id: 5, telegram_id: 9 } };
  await enrichAdminPayload("order", single, supabase);
  assert.equal(single.data.avatar_url, R2_B);

  const dashboard = { success: true, data: { ordersCount: 1, recentOrders: [{ id: 5, telegram_id: 9 }] } };
  await enrichAdminPayload("dashboard", dashboard, supabase);
  assert.equal(dashboard.data.recentOrders[0].avatar_url, R2_B);
  assert.equal(dashboard.data.ordersCount, 1);
});

test("enrichAdminPayload: users list skips non-Telegram users and fills legacy photo_url", async () => {
  const supabase = fakeSupabase({ users: [{ telegram_id: 111, telegram_photo_url: R2_A }] });
  const body = {
    success: true,
    data: [
      { id: "tg_111", telegram_id: 111, photo_url: null, avatar_url: null },
      { id: "auth_x", telegram_id: null, email: "a@b.c" },
    ],
  };
  await enrichAdminPayload("users", body, supabase);
  assert.equal(body.data[0].avatar_url, R2_A);
  assert.equal(body.data[0].photo_url, R2_A);
  assert.equal(body.data[0].customer_photo_url, R2_A);
  assert.equal("avatar_url" in body.data[1], false);
});

test("enrichAdminPayload: error bodies are left untouched", async () => {
  const supabase = fakeSupabase();
  const body = { success: false, message: "x" };
  await enrichAdminPayload("orders", body, supabase);
  assert.deepEqual(body, { success: false, message: "x" });
  assert.equal(supabase.calls.length, 0);
});

function fakeRes(statusCode = 200) {
  const res = { statusCode, headersSent: false, sent: null };
  res.done = new Promise((resolve) => {
    res.json = (body) => {
      res.sent = body;
      res.headersSent = true;
      resolve(body);
      return res;
    };
  });
  return res;
}

test("middleware enriches a successful JSON response", async () => {
  const supabase = fakeSupabase({ users: [{ telegram_id: 111, telegram_photo_url: R2_A }] });
  const middleware = createAvatarEnrichMiddleware("orders", () => supabase);
  const res = fakeRes();
  let nextCalled = false;
  middleware({}, res, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
  res.json({ success: true, data: [{ id: 1, telegram_id: 111 }] });
  const sent = await res.done;
  assert.equal(sent.data[0].avatar_url, R2_A);
});

test("middleware does not query for error responses", async () => {
  const supabase = fakeSupabase();
  const middleware = createAvatarEnrichMiddleware("orders", () => supabase);
  const res = fakeRes(401);
  middleware({}, res, () => {});
  res.json({ success: false, message: "Admin sessiyasi yaroqsiz" });
  const sent = await res.done;
  assert.equal(sent.success, false);
  assert.equal(supabase.calls.length, 0);
});

test("middleware still responds when enrichment crashes", async () => {
  const middleware = createAvatarEnrichMiddleware("orders", () => {
    throw new Error("supabase not configured");
  });
  const res = fakeRes();
  middleware({}, res, () => {});
  res.json({ success: true, data: [{ id: 1, telegram_id: 111 }] });
  const sent = await res.done;
  assert.equal(sent.success, true);
  assert.equal(sent.data[0].id, 1);
});
