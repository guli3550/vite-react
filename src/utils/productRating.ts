/** Only real review data is shown: missing or invalid values become 0. */
export function reviewCountOf(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export function ratingOf(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.min(5, n) : 0;
}
