export const ADMIN_FULL_REFRESH_INTERVAL_MS = 5 * 60_000;
export const ADMIN_SECTION_REFRESH_INTERVAL_MS = 60_000;

/** Returns true when a refresh is due, including the first refresh. */
export function isAdminRefreshDue(
  lastRefreshAt: number,
  now: number,
  intervalMs: number,
): boolean {
  return !Number.isFinite(lastRefreshAt) ||
    lastRefreshAt <= 0 ||
    now - lastRefreshAt >= intervalMs;
}
