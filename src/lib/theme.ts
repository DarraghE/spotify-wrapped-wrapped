import type { CSSProperties } from "react";
import type { BodyFont, DisplayFont, ShopTheme } from "./types";

const DISPLAY: Record<DisplayFont, string> = {
  anton: "var(--f-anton)",
  fraunces: "var(--f-fraunces)",
  instrument: "var(--f-instrument)",
  syne: "var(--f-syne)",
  unbounded: "var(--f-unbounded)",
  dmserif: "var(--f-dmserif)",
  spacemono: "var(--f-spacemono)",
  bricolage: "var(--f-bricolage)",
};

const BODY: Record<BodyFont, string> = {
  inter: "var(--f-inter)",
  spacegrotesk: "var(--f-spacegrotesk)",
  spacemono: "var(--f-spacemono)",
  fraunces: "var(--f-fraunces)",
};

/** Display fonts that look best set in all caps. */
export const UPPERCASE_DISPLAY = new Set<DisplayFont>(["anton", "unbounded", "syne", "spacemono"]);

export function themeVars(theme: ShopTheme): CSSProperties {
  const p = theme.palette;
  return {
    "--bg": p.bg,
    "--surface": p.surface,
    "--ink": p.ink,
    "--accent": p.accent,
    "--accent2": p.accent2,
    "--font-d": DISPLAY[theme.displayFont],
    "--font-b": BODY[theme.bodyFont],
    background: p.bg,
    color: p.ink,
    fontFamily: BODY[theme.bodyFont],
  } as CSSProperties;
}

/** Readable text colour on top of an arbitrary hex background. */
export function onColor(hex: string) {
  const n = parseInt(hex.replace("#", ""), 16);
  if (Number.isNaN(n)) return "#000";
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? "#0b0b0b" : "#ffffff";
}

export function formatPrice(price: number | null, currency: string | null) {
  if (price == null) return null;
  try {
    return new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency: (currency || "USD").toUpperCase(),
      maximumFractionDigits: price % 1 === 0 ? 0 : 2,
    }).format(price);
  } catch {
    return `${price} ${currency ?? ""}`.trim();
  }
}
