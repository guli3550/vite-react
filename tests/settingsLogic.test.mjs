import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  clearTemporaryCache,
  extractSocialHandle,
  formatKilobytes,
  getSharePayload,
  isClearableCacheKey,
  isPreservedStorageKey,
  measureStorageUsage,
  recommendApparelSize,
  recommendBraSize,
  toSafeExternalHref,
} from "../src/utils/settingsLogic.ts";

function createMemoryStorage(initialEntries = {}) {
  const map = new Map(Object.entries(initialEntries));
  return {
    get length() {
      return map.size;
    },
    key(index) {
      return Array.from(map.keys())[index] ?? null;
    },
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    removeItem(key) {
      map.delete(key);
    },
    snapshot() {
      return Object.fromEntries(map.entries());
    },
  };
}

describe("settingsLogic storage & safe cache cleanup", () => {
  it("preserves authentication, cart, wishlist, addresses, avatars, promos, and user settings", () => {
    const preserved = [
      "guli_access_token",
      "guli_refresh_token",
      "guli_auth_user",
      "guli_guest_token",
      "guli_theme",
      "guli_theme_u1",
      "guli_lang",
      "guli_lang_u1",
      "guli_currency_u1",
      "guli_haptics_u1",
      "guli_density_u1",
      "guli_avatar_u1",
      "guli_saved_addresses_u1",
      "cart",
      "wishlist",
      "guli_added_promos",
    ];
    for (const key of preserved) {
      assert.equal(isPreservedStorageKey(key), true, `${key} should be preserved`);
      assert.equal(isClearableCacheKey(key), false, `${key} must not be clearable`);
    }
  });

  it("identifies temporary cache keys cleanly and deletes only temporary cache", () => {
    const storage = createMemoryStorage({
      guli_access_token: "secret-jwt-token",
      guli_auth_user: '{"id":"u1","phone":"+998901234567"}',
      cart: '[{"id":"p1","qty":1}]',
      wishlist: '["p1","p2"]',
      guli_saved_addresses_u1: '[{"id":"addr-1"}]',
      guli_theme_u1: "dark",
      orders: '[{"id":"ord-1"}]',
      guli_orders: '[{"id":"ord-1"}]',
      guli_banner_fetch_cache: '{"banners":[]}',
      guli_public_reels_cache: '{"items":[]}',
      guli_chat_media_msg99: "data:image/png;base64,abc123",
      guli_order_states_u1: '{"1":"delivered"}',
    });

    const before = measureStorageUsage(storage);
    assert.equal(before.cacheKeyCount, 6);
    assert.ok(before.cacheBytes > 0);
    assert.ok(before.preservedBytes > 0);

    const cleared = clearTemporaryCache(storage);
    assert.equal(cleared.removedKeys.length, 6);
    assert.ok(cleared.freedBytes === before.cacheBytes);

    const remaining = storage.snapshot();
    assert.equal(remaining.guli_access_token, "secret-jwt-token");
    assert.equal(remaining.cart, '[{"id":"p1","qty":1}]');
    assert.equal(remaining.wishlist, '["p1","p2"]');
    assert.equal(remaining.guli_saved_addresses_u1, '[{"id":"addr-1"}]');
    assert.equal(remaining.guli_theme_u1, "dark");
    assert.equal(remaining.orders, undefined);
    assert.equal(remaining.guli_banner_fetch_cache, undefined);

    const after = measureStorageUsage(storage);
    assert.equal(after.cacheKeyCount, 0);
    assert.equal(after.cacheBytes, 0);
    assert.equal(after.cacheLabel, "0.0 KB");
  });

  it("formats kilobytes safely for zero, tiny, and normal payloads", () => {
    assert.equal(formatKilobytes(0), "0.0 KB");
    assert.equal(formatKilobytes(20), "0.1 KB");
    assert.equal(formatKilobytes(2048), "2.0 KB");
  });
});

describe("settingsLogic interactive size calculator", () => {
  it("calculates bra band & cup size accurately and flags chart matches", () => {
    const res75B = recommendBraSize(75, 90);
    assert.deepEqual(res75B, {
      size: "75B",
      band: 75,
      cup: "B",
      inChart: true,
    });

    const res80C = recommendBraSize(80, 97);
    assert.deepEqual(res80C, {
      size: "80C",
      band: 80,
      cup: "C",
      inChart: true,
    });

    assert.equal(recommendBraSize(80, 75), null);
    assert.equal(recommendBraSize(40, 85), null);
  });

  it("calculates apparel / sleepwear size across XS–XL", () => {
    const xs = recommendApparelSize(63, 88);
    assert.equal(xs?.intl, "XS");
    assert.equal(xs?.uz, "40–42");

    const m = recommendApparelSize(73, 98);
    assert.equal(m?.intl, "M");
    assert.equal(m?.uz, "44–46");

    const xl = recommendApparelSize(85, 110);
    assert.equal(xl?.intl, "XL");

    assert.equal(recommendApparelSize(30, 88), null);
  });
});

describe("settingsLogic links & localized sharing", () => {
  it("sanitizes unsafe URLs and extracts clean @handles", () => {
    assert.equal(toSafeExternalHref("javascript:alert(1)"), "#");
    assert.equal(toSafeExternalHref("https://instagram.com/guli_3550_"), "https://instagram.com/guli_3550_");
    assert.equal(toSafeExternalHref("tel:+998905811117"), "tel:+998905811117");
    assert.equal(extractSocialHandle("https://instagram.com/guli_3550_/", "@fallback"), "@guli_3550_");
    assert.equal(extractSocialHandle("https://tiktok.com/@guli_3550", "@fallback"), "@guli_3550");
    assert.equal(extractSocialHandle("invalid-url", "@fallback"), "@fallback");
  });

  it("returns localized share payloads for uz, ru, and en", () => {
    const uz = getSharePayload("uz");
    const ru = getSharePayload("ru");
    const en = getSharePayload("en");

    assert.equal(uz.url, "https://t.me/guli3550bot");
    assert.match(uz.copiedToast, /Havola/);
    assert.match(ru.copiedToast, /Ссылка/);
    assert.match(en.copiedToast, /Link/);
  });
});
