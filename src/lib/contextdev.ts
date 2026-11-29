import "server-only";
import ContextDev from "context.dev";
import type { Source } from "./types";
import { cached, domainOf, limiter } from "./util";

/**
 * Context.dev does the web work:
 *  - web.search: finds product pages for each gift idea
 *  - web.answers: researches the artists' visual world in the background
 *  - web.scrape (formats.product): verifies product pages that aren't Shopify stores
 */

let client: ContextDev | null = null;
function ctx() {
  if (!process.env.CONTEXT_DEV_API_KEY) throw new Error("CONTEXT_DEV_API_KEY is not set (see .env.example).");
  client ??= new ContextDev({ apiKey: process.env.CONTEXT_DEV_API_KEY, timeout: 45_000, maxRetries: 2 });
  return client;
}

const limit = limiter(Math.max(1, Number(process.env.CONTEXT_DEV_CONCURRENCY ?? 20)));
const TAGS = ["gift-finder"];
const DEBUG = !!process.env.DEBUG_PIPELINE;
async function timed<T>(label: string, fn: () => Promise<T>): Promise<T> {
  if (!DEBUG) return fn();
  const t = Date.now();
  try {
    const v = await fn();
    console.log(`[ctx] ${label} ok ${Date.now() - t}ms`);
    return v;
  } catch (e) {
    console.log(`[ctx] ${label} FAIL ${Date.now() - t}ms ${(e as Error).message?.slice(0, 80)}`);
    throw e;
  }
}

/** Marketplaces, social sites and music services: not where we want to send people. */
const BLOCKED = [
  "spotify.com", "youtube.com", "reddit.com", "pinterest.", "instagram.com", "tiktok.com", "facebook.com",
  "x.com", "twitter.com", "wikipedia.org", "quora.com", "medium.com", "genius.com", "bandcamp.com",
  "discogs.com", "last.fm", "apple.com", "soundcloud.com", "amazon.", "ebay.", "aliexpress.", "temu.com",
  "shein.", "alibaba.com", "dhgate.com", "made-in-china.com", "faire.com", "walmart.com", "target.com",
  "etsy.com", "lyst.", "farfetch.com", "editorialist.com", "wish.com", "4imprint.", "vistaprint.",
  "redbubble.com", "teepublic.com", "zazzle.", "cafepress.", "spreadshirt.", "society6.com", "printful.com",
  "stackexchange.com", "fineartamerica.com", "pixels.com", "displate.com", "ewshopping.com", "desertcart.", "ubuy.", "fruugo.", "onbuy.com", "joom.com", "banggood.com", "lightinthebox.com", "dhgate.", "tradeindia.com", "indiamart.com", "made-in-china.", "github.com", "linkedin.com", "tumblr.com", "wordpress.com", "blogspot.com",
];

export function isBlocked(domain: string) {
  return BLOCKED.some((b) => (b.endsWith(".") ? domain.startsWith(b) || domain.includes("." + b) : domain === b || domain.endsWith("." + b)));
}

export interface Hit {
  url: string;
  title: string;
  description: string;
  relevance: "high" | "medium" | "low";
}

export async function searchProducts(query: string): Promise<Hit[]> {
  const params = {
    // `inurl:products` steers results to individual product pages, mostly on
    // independent Shopify stores, which we can then verify for free.
    query: `${query} inurl:products`,
    numResults: 20,
    languages: ["en" as const],
    descriptionMaxCharacters: 200,
    timeoutOpts: { milliseconds: 20_000, behavior: "return-partial" as const },
    tags: TAGS,
  };
  const res = await cached(`search:${params.query}`, 24 * 3600_000, () => limit(() => timed("search", () => ctx().web.search(params))));
  return (res.results ?? [])
    .filter((r) => r.url && !isBlocked(domainOf(r.url)))
    .map((r) => ({ url: stripTracking(r.url), title: r.title ?? "", description: r.description ?? "", relevance: r.relevance }));
}

function stripTracking(url: string) {
  try {
    const u = new URL(url);
    for (const k of [...u.searchParams.keys()]) {
      if (/^(srsltid|utm_|gclid|fbclid|_pos|_sid|_ss|_psq|_v)/.test(k)) u.searchParams.delete(k);
    }
    u.hash = "";
    return u.toString();
  } catch {
    return url;
  }
}

/** Background research: what these artists' world looks and feels like, from sourced web answers. */
export async function researchArtists(source: Source): Promise<string | null> {
  const names = source.artists.slice(0, 8).map((a) => a.name);
  if (!names.length) return null;
  const task =
    `For each of these artists: ${names.join(", ")}. ` +
    `Describe in short phrases the visual and cultural world around their music: album artwork style, fashion and stage look, ` +
    `recurring imagery and motifs in lyrics and videos, places, eras, scenes or subcultures they belong to, and everyday objects or rituals fans associate with them. ` +
    `Only include things supported by sources. Skip artists you can't find.`;
  const shape = { artists: [{ name: "", look: "", imagery: [""], places: [""], scenes: [""], objects: [""] }] };
  try {
    const res = await cached(`answers:${names.join("|").toLowerCase()}`, 7 * 24 * 3600_000, () =>
      limit(() =>
        ctx().web.answers({
          mode: "fast",
          task,
          json_format: shape,
          timeoutOpts: { milliseconds: 30_000, behavior: "return-partial" },
          tags: TAGS,
        }),
      ),
    );
    const json = res.json_content as { artists?: { name?: string; look?: string; imagery?: string[]; places?: string[]; scenes?: string[]; objects?: string[] }[] } | null;
    const lines = (json?.artists ?? [])
      .filter((a) => a?.name)
      .map((a) => {
        const bits = [a.look, ...(a.imagery ?? []), ...(a.places ?? []), ...(a.scenes ?? []), ...(a.objects ?? [])]
          .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
          .slice(0, 12);
        return bits.length ? `${a.name}: ${bits.join("; ")}` : null;
      })
      .filter(Boolean);
    return lines.length ? lines.join("\n").slice(0, 3500) : null;
  } catch {
    return null;
  }
}

export interface ScrapedProduct {
  title: string;
  brand: string | null;
  siteName: string | null;
  price: number | null;
  currency: string | null;
  images: string[];
}

/** Verifies a non-Shopify product page by reading it with Context.dev. */
export async function scrapeProduct(url: string): Promise<ScrapedProduct | null> {
  try {
    const res = await cached(`scrape:${url}`, 6 * 3600_000, () =>
      limit(() => timed("scrape", () =>
        ctx().web.scrape({
          url,
          formats: { product: true },
          productParams: { dedupeImages: true },
          timeoutOpts: { milliseconds: 20_000, behavior: "fail" },
          tags: TAGS,
        })),
      ),
    );
    const d = res.product?.data;
    if (!res.product?.success || !d?.isProductPage || !d.product) return null;
    const p = d.product;
    if (p.availability === "out_of_stock" || p.availability === "discontinued") return null;
    const images = [p.imageUrl, ...(p.images ?? [])].filter(
      (u, i, all): u is string => typeof u === "string" && /^https?:\/\//.test(u) && all.indexOf(u) === i,
    );
    if (!p.name?.trim() || !images.length) return null;
    return {
      title: p.name.trim(),
      brand: p.brand ?? null,
      siteName: res.metadata?.siteName?.trim() || null,
      price: typeof p.price === "number" && p.price > 0 ? p.price : null,
      currency: p.currency ?? null,
      images: images.slice(0, 2),
    };
  } catch {
    return null;
  }
}

export function contextErrorMessage(err: unknown): string | null {
  if (err instanceof ContextDev.APIError) {
    if (err.status === 401) return "The Context.dev API key was rejected.";
    if (err.status === 402) return "Context.dev credits have run out.";
    if (err.status === 429) return "Context.dev is rate limiting us. Try again in a minute.";
  }
  return null;
}
