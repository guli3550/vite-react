import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  transliterateCyrillicToUzbekLatin,
  matchUzbekistanRegionAndDistrict,
  formatResolvedAddressLine,
  extractExactCheckoutAddress,
} from "../src/utils/uzbekistanGeocoding.ts";

test("transliterateCyrillicToUzbekLatin converts Russian/Uzbek Cyrillic street & city names cleanly", () => {
  assert.equal(transliterateCyrillicToUzbekLatin("ул. Амира Темура"), "Amira Temura");
  assert.equal(transliterateCyrillicToUzbekLatin("Ўзбекистон"), "O‘zbekiston");
  assert.equal(transliterateCyrillicToUzbekLatin("Чиланзарский район"), "Chilanzarskiy rayon");
});

test("matchUzbekistanRegionAndDistrict resolves Cyrillic Tashkent district and Fergana cities", () => {
  const chilonzor = matchUzbekistanRegionAndDistrict(
    "город Ташкент",
    "Чиланзарский район",
    "Ташкент",
    41.275,
    69.205,
  );
  assert.equal(chilonzor.region, "Toshkent sh.");
  assert.equal(chilonzor.district, "Chilonzor tumani");

  const kokand = matchUzbekistanRegionAndDistrict(
    "Ферганская область",
    "",
    "Коканд",
    40.528,
    70.942,
  );
  assert.equal(kokand.region, "Farg‘ona vil.");
  assert.equal(kokand.district, "Qo‘qon sh.");

  const yaypan = matchUzbekistanRegionAndDistrict(
    "Ферганская область",
    "Узбекистанский район",
    "Яйпан",
    40.376,
    70.818,
  );
  assert.equal(yaypan.region, "Farg‘ona vil.");
  assert.equal(yaypan.district, "O‘zbekiston tumani");
});

test("extractExactCheckoutAddress returns 100% synced region, district, street, house, and formattedAddress", () => {
  const resolved = extractExactCheckoutAddress(
    {
      state: "Ташкент",
      city_district: "Юнусабадский район",
      road: "ул. Амира Темура",
      house_number: "дом 107Б",
    },
    41.3385,
    69.2846,
    "nominatim",
  );

  assert.equal(resolved.region, "Toshkent sh.");
  assert.equal(resolved.district, "Yunusobod tumani");
  assert.equal(resolved.street, "Amira Temura");
  assert.equal(resolved.house, "107B");
  assert.equal(
    resolved.formattedAddress,
    formatResolvedAddressLine(resolved),
  );
  assert.equal(
    resolved.formattedAddress,
    "Toshkent sh., Yunusobod tumani, Amira Temura, 107B-uy",
  );
});

test("extractExactCheckoutAddress clears house and street when moved to a point without building metadata", () => {
  const barePoint = extractExactCheckoutAddress(
    {
      state: "Самаркандская область",
      city: "Самарканд",
    },
    39.6542,
    66.9597,
    "nominatim",
  );

  assert.equal(barePoint.region, "Samarqand vil.");
  assert.equal(barePoint.district, "Samarqand sh.");
  assert.equal(barePoint.street, "");
  assert.equal(barePoint.house, "");
  assert.equal(barePoint.formattedAddress, "Samarqand vil., Samarqand sh.");
});

test("CheckoutView uses BTS branch selection instead of the retired home-address map", () => {
  const checkoutSource = fs.readFileSync(
    path.resolve("src/components/CheckoutView.tsx"),
    "utf8",
  );

  // BTS branch picker is the checkout delivery selector.
  assert.match(checkoutSource, /import \{ BtsBranchPicker \} from "\.\/BtsBranchPicker";/);
  assert.match(checkoutSource, /<BtsBranchPicker[\s\S]*?selectedBranch=\{selectedBtsBranch\}/);
  assert.match(checkoutSource, /onSelect=\{onSelectBtsBranch\}/);
  // Checkout requires a selected BTS branch.
  assert.match(checkoutSource, /if \(!selectedBtsBranch\?\.code\)/);
  // The retired GPS map is not rendered in the BTS-only checkout.
  assert.doesNotMatch(checkoutSource, /checkout-location-btn|isMapOpen|3D Aniq Joylashuv Xaritasi|GPS Faol/);
});

test("the app shell prevents browser translation from mutating React-managed checkout DOM", () => {
  const html = fs.readFileSync(path.resolve("index.html"), "utf8");
  assert.match(html, /<html[^>]*class="notranslate"[^>]*translate="no"/);
  assert.match(html, /<body[^>]*class="notranslate"[^>]*translate="no"/);
  assert.match(html, /<div id="root" class="notranslate" translate="no"><\/div>/);
});

test("BTS branch cancel clears only the selected branch through the React callback", () => {
  const pickerSource = fs.readFileSync(
    path.resolve("src/components/BtsBranchPicker.tsx"),
    "utf8",
  );
  assert.match(pickerSource, /onClick=\{\(\) => onSelect\(null\)\}/);
  assert.match(pickerSource, /Bekor qilish/);
});

test("legacy checkout enhancer no longer reparents or removes React-owned checkout nodes", () => {
  const enhancer = fs.readFileSync(path.resolve("public/order-ui-consistency-fix.js"), "utf8");
  const executable = enhancer.replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(executable, /\.checkoutPage|\.checkoutTotal|\.paymentOptionVibrant|insertBefore|button\.remove\(/);
});

test("legacy payment text enhancer never rewrites React-managed text nodes", () => {
  const enhancer = fs.readFileSync(path.resolve("public/payment-workflow-guard.js"), "utf8");
  const executable = enhancer.replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(executable, /MutationObserver|textContent\s*=/);
});
