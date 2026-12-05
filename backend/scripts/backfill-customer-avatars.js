#!/usr/bin/env node
"use strict";

// One-time backfill: copy existing customers' Telegram profile photos to
// Cloudflare R2 (avatars/{telegram_id}/{hash}.webp) and store the public R2 URL
// in users.telegram_photo_url / customers.telegram_photo_url.
//
// Usage (run from the backend/ directory):
//   node scripts/backfill-customer-avatars.js            # dry-run (default, DB reads only)
//   node scripts/backfill-customer-avatars.js --apply    # upload + write URLs
//
// Required env: SUPABASE_URL, SUPABASE_SECRET_KEY
// Extra env for --apply: TELEGRAM_BOT_TOKEN and the R2_* variables used by
// customerAvatarR2.js (R2_PUBLIC_BUCKET_NAME must be guli-market-media).
//
// Safety rules:
//   - Dry-run never calls Telegram or R2 and never writes.
//   - Customers that already have an R2 avatar are skipped (no re-upload).
//   - An existing value is never replaced with null. If Telegram has no photo
//     the customer is reported as "no_photo" and left untouched.
//   - One customer failing never stops the others.

const { createClient } = require("@supabase/supabase-js");
const { toR2AvatarUrl, normalizeTelegramIds } = require("../adminCustomerAvatar");

const APPLY = process.argv.includes("--apply");
const DELAY_MS = 400;
const PAGE_SIZE = 1000;

const SUPABASE_URL = String(process.env.SUPABASE_URL || "").trim();
const SUPABASE_KEY = String(process.env.SUPABASE_SECRET_KEY || "").trim();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function readAll(supabase, table, columns) {
  const rows = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .order("telegram_id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`${table} o'qishda xatolik: ${error.message}`);
    if (!data?.length) break;
    rows.push(...data);
    if (data.length < PAGE_SIZE) break;
  }
  return rows;
}

async function main() {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    console.error("SUPABASE_URL va SUPABASE_SECRET_KEY sozlanmagan.");
    process.exit(1);
  }
  const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  console.log(`Rejim: ${APPLY ? "APPLY (yozadi)" : "DRY-RUN (hech narsa yozilmaydi)"}`);

  const [users, customers, tgUsers] = await Promise.all([
    readAll(supabase, "users", "telegram_id,telegram_photo_url"),
    readAll(supabase, "customers", "telegram_id,telegram_photo_url"),
    readAll(supabase, "telegram_users", "telegram_id,profile_photos"),
  ]);

  const userById = new Map();
  for (const row of users) if (row.telegram_id != null) userById.set(Number(row.telegram_id), row);
  const customerById = new Map();
  for (const row of customers) if (row.telegram_id != null) customerById.set(Number(row.telegram_id), row);
  const tgById = new Map();
  for (const row of tgUsers) if (row.telegram_id != null) tgById.set(Number(row.telegram_id), row);

  const allIds = normalizeTelegramIds([...userById.keys(), ...customerById.keys(), ...tgById.keys()]);

  const report = {
    total: allIds.length,
    already_r2: 0,
    no_target_row: 0,
    candidates: 0,
    uploaded: 0,
    no_photo: 0,
    failed: [],
  };
  const queue = [];

  for (const id of allIds) {
    const user = userById.get(id);
    const customer = customerById.get(id);
    const hasR2 = toR2AvatarUrl(user?.telegram_photo_url) || toR2AvatarUrl(customer?.telegram_photo_url);
    if (hasR2) {
      report.already_r2 += 1;
      continue;
    }
    if (!user && !customer) {
      // The R2 URL would have nowhere to be stored (admin reads users/customers only).
      report.no_target_row += 1;
      continue;
    }
    const photos = tgById.get(id)?.profile_photos;
    const fileId = Array.isArray(photos) && photos.length ? String(photos[0] || "") : "";
    queue.push({ id, fileId, hasUser: Boolean(user), hasCustomer: Boolean(customer) });
  }
  report.candidates = queue.length;

  if (APPLY && queue.length) {
    // Lazy require: loading the R2 runtime is only needed (and only safe) when writing.
    const { uploadTelegramAvatarToR2 } = require("../customerAvatarR2");
    for (const item of queue) {
      try {
        const url = await uploadTelegramAvatarToR2({
          telegramId: item.id,
          photoUrl: "",
          fileId: item.fileId,
        });
        if (!url || !toR2AvatarUrl(url)) {
          report.no_photo += 1;
          console.log(`- ${item.id}: Telegramda profil rasmi yo'q, o'tkazib yuborildi`);
        } else {
          const stamp = new Date().toISOString();
          if (item.hasUser) {
            const { error } = await supabase
              .from("users")
              .update({ telegram_photo_url: url, updated_at: stamp })
              .eq("telegram_id", item.id);
            if (error) throw new Error(`users yozilmadi: ${error.message}`);
          }
          if (item.hasCustomer) {
            const { error } = await supabase
              .from("customers")
              .update({ telegram_photo_url: url, updated_at: stamp })
              .eq("telegram_id", item.id);
            if (error) throw new Error(`customers yozilmadi: ${error.message}`);
          }
          report.uploaded += 1;
          console.log(`+ ${item.id}: ${url}`);
        }
      } catch (error) {
        report.failed.push({ telegram_id: item.id, reason: String(error?.message || error) });
        console.warn(`! ${item.id}: ${error?.message || error}`);
      }
      await sleep(DELAY_MS);
    }
  }

  console.log("\n=== HISOBOT ===");
  console.log(`Jami telegram_id: ${report.total}`);
  console.log(`Allaqachon R2 avatari bor (o'tkazib yuborildi): ${report.already_r2}`);
  console.log(`URL saqlash uchun users/customers qatori yo'q: ${report.no_target_row}`);
  console.log(`Yuklanishi kerak (nomzod): ${report.candidates}`);
  if (APPLY) {
    console.log(`Yuklandi: ${report.uploaded}`);
    console.log(`Telegramda rasmi yo'q: ${report.no_photo}`);
    console.log(`Xato: ${report.failed.length}`);
    for (const f of report.failed) console.log(`  - ${f.telegram_id}: ${f.reason}`);
  } else {
    console.log("Dry-run: hech narsa yuklanmadi va yozilmadi. Yozish uchun --apply bilan ishga tushiring.");
  }
  if (APPLY && report.failed.length) process.exitCode = 2;
}

main().catch((error) => {
  console.error("Backfill to'xtadi:", error?.message || error);
  process.exit(1);
});
