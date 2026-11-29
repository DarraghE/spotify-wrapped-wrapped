"use client";
import type { StreamEvent } from "./types";

/** POSTs JSON and calls onEvent for every NDJSON line the server streams back. */
export async function stream(url: string, body: unknown, onEvent: (e: StreamEvent) => void, signal: AbortSignal) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
  if (!res.ok || !res.body) {
    const err = await res.json().catch(() => null);
    onEvent({ type: "error", message: err?.error ?? "Couldn't reach the server. Try again." });
    return;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      try {
        onEvent(JSON.parse(line));
      } catch {
        /* ignore partial lines */
      }
    }
  }
}

export function detectInput(raw: string): { kind: "spotify" | "text" | "badlink" | "empty"; label?: string } {
  const s = raw.trim();
  if (!s) return { kind: "empty" };
  const m = s.match(/(?:open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?|spotify:)(playlist|album|artist|track)[/:]/i);
  if (m) return { kind: "spotify", label: m[1].toLowerCase() };
  if (/(spotify\.link|spoti\.fi)\//i.test(s)) return { kind: "spotify", label: "link" };
  if (/^https?:\/\/|www\.|\.com\//i.test(s)) return { kind: "badlink" };
  return { kind: "text" };
}

// ------------------------------------------------------------------ colour

function hexToHsl(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", ""), 16);
  const r = ((n >> 16) & 255) / 255,
    g = ((n >> 8) & 255) / 255,
    b = (n & 255) / 255;
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

const hsl = (h: number, s: number, l: number) => `hsl(${h.toFixed(0)} ${(s * 100).toFixed(0)}% ${(l * 100).toFixed(0)}%)`;

/** Turns Spotify's cover colour into a glow behind the results hero. */
export function themeFrom(hex: string | null): Record<string, string> {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return {};
  const [h, s] = hexToHsl(hex);
  const grey = s < 0.12;
  return { "--glow": hsl(h, grey ? 0.1 : Math.min(0.85, Math.max(0.5, s)), grey ? 0.3 : 0.42) };
}
