import test from "node:test";
import assert from "node:assert/strict";
import {
  ADMIN_FULL_REFRESH_INTERVAL_MS,
  ADMIN_SECTION_REFRESH_INTERVAL_MS,
  isAdminRefreshDue,
} from "../src/admin/utils/adminRefreshPolicy.ts";

test("AdminPro full refresh is throttled to five minutes", () => {
  assert.equal(ADMIN_FULL_REFRESH_INTERVAL_MS, 300_000);
  assert.equal(isAdminRefreshDue(0, 10_000, ADMIN_FULL_REFRESH_INTERVAL_MS), true);
  assert.equal(isAdminRefreshDue(10_000, 309_999, ADMIN_FULL_REFRESH_INTERVAL_MS), false);
  assert.equal(isAdminRefreshDue(10_000, 310_000, ADMIN_FULL_REFRESH_INTERVAL_MS), true);
});

test("Admin section refresh keeps a one-minute fallback interval", () => {
  assert.equal(ADMIN_SECTION_REFRESH_INTERVAL_MS, 60_000);
  assert.equal(isAdminRefreshDue(20_000, 79_999, ADMIN_SECTION_REFRESH_INTERVAL_MS), false);
  assert.equal(isAdminRefreshDue(20_000, 80_000, ADMIN_SECTION_REFRESH_INTERVAL_MS), true);
});
