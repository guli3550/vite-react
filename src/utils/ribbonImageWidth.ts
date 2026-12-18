/**
 * Picks which pre-generated R2 variant (…-400.webp / …-800.webp) the homepage
 * category ribbon should download. The upload pipeline stores 400/800/1600px
 * WebP files; a 1600px file is never needed for a small ribbon card.
 */
export type RibbonWidth = 400 | 800;

export interface RibbonDeviceHints {
  /** Rendered card width in CSS pixels. */
  cssWidth: number;
  /** window.devicePixelRatio */
  dpr: number;
  /** navigator.connection.effectiveType: "slow-2g" | "2g" | "3g" | "4g" */
  effectiveType?: string;
  /** navigator.connection.saveData */
  saveData?: boolean;
  /** navigator.deviceMemory in GB */
  deviceMemory?: number;
  /** navigator.hardwareConcurrency */
  cores?: number;
}

/** Approximate rendered width of a ribbon card on phones. */
export const RIBBON_CARD_CSS_WIDTH = 150;

export function chooseRibbonWidth(hints: RibbonDeviceHints): RibbonWidth {
  if (hints.saveData) return 400;
  if (hints.effectiveType && ["slow-2g", "2g", "3g"].includes(hints.effectiveType)) return 400;
  if (typeof hints.deviceMemory === "number" && hints.deviceMemory <= 2) return 400;
  if (typeof hints.cores === "number" && hints.cores <= 2) return 400;

  const needed = Math.ceil(Math.max(1, hints.cssWidth) * Math.max(1, hints.dpr));
  return needed > 400 ? 800 : 400;
}

type NetworkInformationLike = { effectiveType?: string; saveData?: boolean };
type NavigatorLike = Navigator & {
  connection?: NetworkInformationLike;
  deviceMemory?: number;
};

export function readRibbonDeviceHints(): RibbonDeviceHints {
  if (typeof navigator === "undefined" || typeof window === "undefined") {
    return { cssWidth: RIBBON_CARD_CSS_WIDTH, dpr: 1 };
  }
  const nav = navigator as NavigatorLike;
  return {
    cssWidth: RIBBON_CARD_CSS_WIDTH,
    dpr: window.devicePixelRatio || 1,
    effectiveType: nav.connection?.effectiveType,
    saveData: nav.connection?.saveData,
    deviceMemory: nav.deviceMemory,
    cores: nav.hardwareConcurrency,
  };
}

export function getRibbonWidth(): RibbonWidth {
  return chooseRibbonWidth(readRibbonDeviceHints());
}
