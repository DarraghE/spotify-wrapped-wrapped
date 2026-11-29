import "server-only";
import { cached, limiter } from "./util";

/**
 * Most independent shops run on Shopify, and every Shopify product page has a
 * public JSON twin (`/products/<handle>.js`). Reading it verifies the product
 * is real, in stock and priced, in ~100ms and without spending API credits.
 */

const limit = limiter(24);
// Send no custom headers: setting accept or user-agent explicitly trips Shopify bot protection (429).

export interface ShopifyProduct {
  title: string;
  vendor: string;
  type: string;
  description: string;
  price: number;
  priceFrom: boolean;
  currency: string | null;
  store: string;
  image: string;
  image2: string | null;
  aspect: number;
  url: string;
}

interface ProductJs {
  title?: string;
  handle?: string;
  vendor?: string;
  type?: string;
  description?: string;
  available?: boolean;
  price?: number;
  price_min?: number;
  price_max?: number;
  gift_card?: boolean;
  featured_image?: string;
  images?: string[];
  media?: { aspect_ratio?: number; src?: string; media_type?: string }[];
}

export function productJsonUrl(url: string): string | null {
  try {
    const u = new URL(url);
    const m = u.pathname.match(/^(\/[a-z]{2}(?:-[a-z]{2})?)?(?:\/collections\/[^/]+)?\/products\/([^/?#.]+)/i);
    if (!m) return null;
    return `${u.origin}${m[1] ?? ""}/products/${m[2]}.js`;
  } catch {
    return null;
  }
}

// When shops start rate limiting us (429), stop asking for a while and let the
// caller verify through Context.dev instead.
let pausedUntil = 0;
export const directPaused = () => Date.now() < pausedUntil;

async function getJson<T>(url: string, timeout = 6000): Promise<T | null> {
  if (directPaused()) return null;
  try {
    const res = await limit(() => fetch(url, { redirect: "follow", signal: AbortSignal.timeout(timeout) }));
    if (res.status === 429) {
      pausedUntil = Date.now() + 10 * 60_000;
      return null;
    }
    if (!res.ok) return null;
    // Shopify serves .js as text/javascript; anything that isn't JSON (an HTML page) fails to parse.
    if ((res.headers.get("content-type") ?? "").includes("html")) return null;
    return JSON.parse(await res.text()) as T;
  } catch {
    return null;
  }
}

const decode = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ");

export function prettyDomain(urlOrOrigin: string) {
  const host = new URL(urlOrOrigin).hostname.replace(/^(www|shop|store|us|uk|en)\./, "");
  const base = host.split(".")[0];
  return base.length > 2 ? base.charAt(0).toUpperCase() + base.slice(1) : host;
}

/** Shop name and the currency it shows prices in. One lookup per shop, cached. */
function storeInfo(origin: string) {
  return cached(`store:${origin}`, 24 * 3600_000, async () => {
    const [meta, cart] = await Promise.all([
      getJson<{ name?: string; currency?: string }>(`${origin}/meta.json`, 5000),
      getJson<{ currency?: string }>(`${origin}/cart.js`, 5000),
    ]);
    if (!meta && !cart) throw new Error("no store info"); // don't cache a miss
    const name = meta?.name ? decode(meta.name).trim() : "";
    return {
      name: name && name.length <= 40 && !/^my store$/i.test(name) ? name : prettyDomain(origin),
      currency: cart?.currency ?? meta?.currency ?? null,
    };
  }).catch(() => ({ name: prettyDomain(origin), currency: null as string | null }));
}

export function cdnImage(src: string, width = 720) {
  let s = src.startsWith("//") ? `https:${src}` : src;
  if (/cdn\.shopify\.com|\/cdn\/shop\//.test(s)) {
    s = s.replace(/([?&])width=\d+&?/, "$1").replace(/[?&]$/, "");
    s += (s.includes("?") ? "&" : "?") + `width=${width}`;
  }
  return s;
}

/** fallback: true means we couldn't tell, so verify another way. */
export type Verdict = { ok: true; product: ShopifyProduct } | { ok: false; reason: string; fallback?: boolean };

export async function verifyShopify(url: string): Promise<Verdict> {
  const jsonUrl = productJsonUrl(url);
  if (!jsonUrl || directPaused()) return { ok: false, reason: "skipped", fallback: true };
  const origin = new URL(jsonUrl).origin;
  const p = await cached(`pjs:${jsonUrl}`, 3600_000, async () => {
    const j = await getJson<ProductJs>(jsonUrl);
    if (!j) throw new Error("miss"); // don't cache a miss
    return j;
  }).catch(() => null);
  if (!p) return { ok: false, reason: "no product json", fallback: true };
  if (!p.title || !p.handle) return { ok: false, reason: "no title" };
  if (p.available === false) return { ok: false, reason: "sold out" };
  if (p.gift_card || /gift ?card/i.test(p.type ?? "")) return { ok: false, reason: "gift card" };
  const price = (p.price_min ?? p.price ?? 0) / 100;
  if (!(price > 0)) return { ok: false, reason: "no price" };

  const images = [p.featured_image, ...(p.images ?? [])].filter(
    (s, i, all): s is string => typeof s === "string" && s.length > 4 && all.indexOf(s) === i,
  );
  if (!images.length) return { ok: false, reason: "no image" };
  const store = await storeInfo(origin);
  const firstMedia = p.media?.find((m) => m.media_type === "image" || m.aspect_ratio);
  const aspect = Math.min(1.5, Math.max(0.66, firstMedia?.aspect_ratio ?? 1));

  return {
    ok: true,
    product: {
      title: decode(p.title).trim(),
      vendor: p.vendor ?? "",
      type: p.type ?? "",
      description: decode((p.description ?? "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim().slice(0, 220),
      price,
      priceFrom: (p.price_max ?? 0) > (p.price_min ?? 0),
      currency: store.currency,
      store: store.name,
      image: cdnImage(images[0]),
      image2: images[1] ? cdnImage(images[1]) : null,
      aspect,
      url: `${origin}${new URL(jsonUrl).pathname.replace(/\.js$/, "")}`,
    },
  };
}
