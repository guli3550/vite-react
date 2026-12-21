"use strict";

// Preloaded before backend/index.js (see package.json "start").
// Keeps the homepage category-ribbon manifest on the R2 CDN up to date:
//   * after any successful non-GET /api/admin/products* request (debounced), and
//   * once shortly after boot if the object does not exist yet.
// Customers never trigger this; it costs one small Supabase read per product change.

const express = require("express");
const { createClient } = require("@supabase/supabase-js");
const { uploadMedia, getR2Storage, objectKey } = require("./r2StorageRuntime");
const {
  buildCategoryRibbonManifest,
  buildProfileProductsManifest,
  PROFILE_PRODUCTS_MANIFEST_OBJECT_PATH,
  MANIFEST_BUCKET,
  MANIFEST_OBJECT_PATH,
} = require("./categoryRibbonManifest");

const ENABLED = String(process.env.CATEGORY_RIBBON_MANIFEST || "1") !== "0";
const DEBOUNCE_MS = 5000;
const BOOT_CHECK_MS = 20000;
const COLUMNS = "id,product_code,name,title,category,price,old_price,image,images,description,sizes,colors,rating,reviews,stock,featured,active,sort_order,created_at";

let supabaseClient = null;
let timer = null;
let running = false;
let rerun = false;

function getSupabase() {
  if (supabaseClient) return supabaseClient;
  const url = String(process.env.SUPABASE_URL || "").trim();
  const key = String(process.env.SUPABASE_SECRET_KEY || "").trim();
  if (!url || !key) return null;
  supabaseClient = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return supabaseClient;
}

async function publishManifest(reason) {
  const supabase = getSupabase();
  if (!supabase) {
    console.warn("[category-ribbon] Supabase sozlanmagan, manifest yangilanmadi");
    return;
  }
  const { data, error } = await supabase
    .from("products")
    .select(COLUMNS)
    .eq("active", true)
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) throw error;

  const manifest = buildCategoryRibbonManifest(data || []);
  const profileManifest = buildProfileProductsManifest(data || []);
  const cacheOptions = {
    contentType: "application/json; charset=utf-8",
    cacheControl: "public, max-age=300, stale-while-revalidate=600",
  };
  await Promise.all([
    uploadMedia(MANIFEST_BUCKET, MANIFEST_OBJECT_PATH, Buffer.from(JSON.stringify(manifest), "utf8"), cacheOptions),
    uploadMedia(MANIFEST_BUCKET, PROFILE_PRODUCTS_MANIFEST_OBJECT_PATH, Buffer.from(JSON.stringify(profileManifest), "utf8"), cacheOptions),
  ]);
  console.log("[category-ribbon] manifest yangilandi (" + reason + "): " + manifest.items.length + " ta mahsulot");
  console.log("[profile-products] R2 manifest yangilandi (" + reason + "): " + profileManifest.items.length + " ta faol mahsulot");
}

async function runPublish(reason) {
  if (running) {
    rerun = true;
    return;
  }
  running = true;
  try {
    await publishManifest(reason);
  } catch (error) {
    console.warn("[category-ribbon] manifest yangilanmadi:", error && error.message ? error.message : error);
  } finally {
    running = false;
    if (rerun) {
      rerun = false;
      schedule("rerun");
    }
  }
}

function schedule(reason) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void runPublish(reason);
  }, DEBOUNCE_MS);
  if (typeof timer.unref === "function") timer.unref();
}

if (ENABLED) {
  const originalHandle = express.application.handle;
  express.application.handle = function categoryRibbonHandle(req, res, next) {
    try {
      const method = String(req.method || "").toUpperCase();
      if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
        const path = String(req.url || "").split("?")[0];
        if (/^\/api\/admin\/products(\/|$)/.test(path)) {
          res.once("finish", () => {
            if (res.statusCode >= 200 && res.statusCode < 300) schedule("admin-products-write");
          });
        }
      }
    } catch {
      // Never let the publisher interfere with request handling.
    }
    return originalHandle.call(this, req, res, next);
  };

  const bootTimer = setTimeout(async () => {
    try {
      const storage = getR2Storage(MANIFEST_BUCKET);
      const categoryUrl = storage.publicObjectUrl(objectKey(MANIFEST_BUCKET, MANIFEST_OBJECT_PATH));
      const profileUrl = storage.publicObjectUrl(objectKey(MANIFEST_BUCKET, PROFILE_PRODUCTS_MANIFEST_OBJECT_PATH));
      const [categoryResponse, profileResponse] = await Promise.all([
        fetch(categoryUrl, { method: "HEAD" }),
        fetch(profileUrl, { method: "HEAD" }),
      ]);
      // The profile manifest may be missing even when the older category
      // manifest already exists. Publish both if either public object is absent.
      if (categoryResponse.status === 404 || profileResponse.status === 404) {
        await runPublish("boot-missing");
      }
    } catch (error) {
      console.warn("[category-ribbon] boot tekshiruvi o'tkazib yuborildi:", error && error.message ? error.message : error);
    }
  }, BOOT_CHECK_MS);
  if (typeof bootTimer.unref === "function") bootTimer.unref();
}
