import "server-only";
import ContextDev from "context.dev";
import { cached } from "./cache";
import { createLimiter } from "./limiter";
import type { Currency, MusicalUniverse } from "./types";

/**
 * All Context.dev traffic lives here. Endpoints used (per docs.context.dev):
 *  - POST /v1/web/answers  -> client.web.answers   (cultural research, sourced)
 *  - POST /v1/web/search   -> client.web.search    (product discovery)
 *  - POST /v1/web/scrape   -> client.web.scrape    (formats.product: verify + extract)
 */

let client: ContextDev | null = null;
function getClient() {
  if (!process.env.CONTEXT_DEV_API_KEY) {
    throw new Error("CONTEXT_DEV_API_KEY is not set. Add it to .env.local (see .env.example).");
  }
  if (!client) {
    client = new ContextDev({
      apiKey: process.env.CONTEXT_DEV_API_KEY,
      timeout: 70_000,
      // The SDK retries 408/429/5xx and honours Retry-After, which matters on
      // the Free plan's 10 requests/minute limit.
      maxRetries: 3,
    });
  }
  return client;
}

// Shared across concurrent requests in this process: stays inside the plan's
// concurrency limit instead of tripping 429s.
const limit = createLimiter(Math.max(1, Number(process.env.CONTEXT_DEV_MAX_CONCURRENCY ?? 5)));

export interface CallMeter {
  calls: number;
  credits: number;
}

export function newMeter(): CallMeter {
  return { calls: 0, credits: 0 };
}

function meterAdd(meter: CallMeter, hit: boolean, credits: number | undefined) {
  if (hit) return;
  meter.calls += 1;
  meter.credits += credits ?? 0;
}

const TAGS = ["spotify-wrapped-wrapped"];

export const EXCLUDED_DOMAINS = [
  "spotify.com",
  "youtube.com",
  "reddit.com",
  "pinterest.com",
  "pinterest.co.uk",
  "instagram.com",
  "tiktok.com",
  "facebook.com",
  "x.com",
  "twitter.com",
  "wikipedia.org",
  "quora.com",
  "medium.com",
  "genius.com",
  "bandcamp.com",
  "discogs.com",
  "last.fm",
  "music.apple.com",
  "soundcloud.com",
  "amazon.com",
  "amazon.co.uk",
  "amazon.de",
  "ebay.com",
  "ebay.co.uk",
  "aliexpress.com",
  "temu.com",
  "shein.com",
  "made-in-china.com",
  "alibaba.com",
  "dhgate.com",
  "faire.com",
  "superiorpromos.com",
  "discountmugs.com",
  "ecobranders.com",
  "4imprint.com",
  "lyst.co.uk",
  "lyst.com",
  "editorialist.com",
  "farfetch.com",
  "walmart.com",
  "target.com",
  "tjmaxx.tjx.com",
  "stackexchange.com",
];

export function isExcluded(host: string) {
  const h = host.replace(/^www\./, "").toLowerCase();
  return EXCLUDED_DOMAINS.some((d) => h === d || h.endsWith("." + d)) || /(^|\.)(amazon|ebay)\./.test(h);
}

export function countryFor(currency: Currency) {
  return ({ GBP: "gb", USD: "us", EUR: "ie", CAD: "ca", AUD: "au" } as const)[currency];
}

// ---------------------------------------------------------------- research

const RESEARCH_SHAPE = {
  artists: [
    {
      name: "",
      genres: [""],
      era: "",
      influences: [""],
      movements: [""],
      visual_aesthetic: "",
      imagery: [""],
      places: [""],
    },
  ],
  shared_threads: [""],
};

type ResearchJson = {
  artists?: {
    name?: string;
    genres?: string[];
    era?: string;
    influences?: string[];
    movements?: string[];
    visual_aesthetic?: string;
    imagery?: string[];
    places?: string[];
  }[];
  shared_threads?: string[];
};

const strs = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim().length > 0).map((s) => s.trim()) : [];

export async function researchMusic(
  artists: string[],
  tracks: string[],
  vibe: string | undefined,
  meter: CallMeter,
): Promise<MusicalUniverse> {
  const focus = artists.slice(0, 8);
  const trackLine = tracks.length ? ` Songs they love include: ${tracks.slice(0, 10).join("; ")}.` : "";
  const vibeLine = vibe ? ` Their taste in their own words: ${vibe}.` : "";
  // Without artist names, ask for the artists behind the songs, or the most
  // representative artists of the described taste, and research those.
  const subject = focus.length
    ? `Research the music of these artists: ${focus.join(", ")}.${trackLine}${vibeLine} `
    : `Someone's music taste is described below.${trackLine}${vibeLine} ` +
      `Identify 3-6 artists who best represent this taste (the artists of the songs listed, if any) and research their music. `;
  const task =
    subject +
    `For each artist give their genres, era, key artistic influences, the cultural or musical movements they belong to, ` +
    `their visual aesthetic (album artwork, photography, fashion, stage design), recurring imagery and motifs in their work, ` +
    `and places strongly associated with them or their sound. Then list the aesthetic and cultural threads the artists share. ` +
    `Use short phrases. Only include facts supported by sources.`;

  const { value, hit } = await cached("answers", { focus, tracks: tracks.slice(0, 10), vibe: vibe ?? "" }, () =>
    limit(() =>
      getClient().web.answers({
        mode: "fast",
        task,
        json_format: RESEARCH_SHAPE,
        timeoutOpts: { milliseconds: 30_000, behavior: "return-partial" },
        tags: TAGS,
      }),
    ),
  );
  meterAdd(meter, hit, value.key_metadata?.credits_consumed);

  const json = (value.json_content ?? {}) as ResearchJson;
  return {
    artists: (json.artists ?? [])
      .filter((a) => a && typeof a.name === "string" && a.name)
      .map((a) => ({
        name: a.name!.trim(),
        genres: strs(a.genres),
        era: typeof a.era === "string" ? a.era : "",
        influences: strs(a.influences),
        movements: strs(a.movements),
        visualAesthetic: typeof a.visual_aesthetic === "string" ? a.visual_aesthetic : "",
        imagery: strs(a.imagery),
        places: strs(a.places),
      })),
    sharedThreads: strs(json.shared_threads),
    sources: strs(value.sources).slice(0, 24),
    partial: Boolean(value.partial),
  };
}

// ---------------------------------------------------------------- search

export interface SearchHit {
  url: string;
  title: string;
  description: string;
  relevance: "high" | "medium" | "low";
}

export async function searchWeb(query: string, meter: CallMeter): Promise<SearchHit[]> {
  // `inurl:products` steers results towards individual product pages on
  // independent (largely Shopify-powered) stores. Domain filtering happens
  // locally: in testing, excludeDomains/country filters starved the results.
  const params = {
    query: `${query} inurl:products`,
    numResults: 20,
    languages: ["en" as const],
    descriptionMaxCharacters: 280,
    timeoutOpts: { milliseconds: 25_000, behavior: "return-partial" as const },
    tags: TAGS,
  };
  const { value, hit } = await cached("search", params, () => limit(() => getClient().web.search(params)));
  meterAdd(meter, hit, value.key_metadata?.credits_consumed);
  return (value.results ?? [])
    .filter((r) => {
      try {
        return !isExcluded(new URL(r.url).hostname);
      } catch {
        return false;
      }
    })
    .map((r) => ({ url: cleanUrl(r.url), title: r.title, description: r.description, relevance: r.relevance }));
}

/** Drops tracking parameters (srsltid, utm_*) so links and caching stay clean. */
export function cleanUrl(url: string) {
  try {
    const u = new URL(url);
    for (const k of [...u.searchParams.keys()]) {
      if (k === "srsltid" || k.startsWith("utm_") || k === "gclid") u.searchParams.delete(k);
    }
    return u.toString();
  } catch {
    return url;
  }
}

// ---------------------------------------------------------------- product verification

export interface ScrapedProduct {
  name: string;
  brand: string | null;
  description: string | null;
  price: number | null;
  currency: string | null;
  availability: string | null;
  images: string[];
}

export type ScrapeOutcome =
  | { ok: true; product: ScrapedProduct }
  | { ok: false; reason: string };

export async function scrapeProduct(url: string, currency: Currency, meter: CallMeter): Promise<ScrapeOutcome> {
  try {
    const { value, hit } = await cached("product", { url, currency }, () =>
      limit(() =>
        getClient().web.scrape({
          url,
          formats: { product: true },
          productParams: { dedupeImages: true },
          // Fetch from the buyer's country so prices come back in their currency.
          sharedParams: { country: countryFor(currency).toUpperCase() },
          timeoutOpts: { milliseconds: 25_000, behavior: "fail" },
          tags: TAGS,
        }),
      ),
    );
    meterAdd(meter, hit, value.key_metadata?.credits_consumed);

    const out = value.product;
    if (!out?.success || !out.data) {
      return { ok: false, reason: out?.message ? shorten(out.message) : "Page could not be read" };
    }
    if (!out.data.isProductPage || !out.data.product) return { ok: false, reason: "Not a product page" };
    const p = out.data.product;
    const images = [p.imageUrl, ...(p.images ?? [])].filter(
      (u, i, all): u is string => typeof u === "string" && /^https?:\/\//i.test(u) && all.indexOf(u) === i,
    );
    if (!p.name?.trim()) return { ok: false, reason: "No product name on page" };
    if (!images.length) return { ok: false, reason: "No product image on page" };
    if (p.availability === "out_of_stock" || p.availability === "discontinued") {
      return { ok: false, reason: p.availability === "discontinued" ? "Discontinued" : "Out of stock" };
    }
    return {
      ok: true,
      product: {
        name: p.name.trim(),
        brand: p.brand,
        description: p.description,
        price: typeof p.price === "number" && p.price > 0 ? p.price : null,
        currency: p.currency,
        availability: p.availability,
        images: images.slice(0, 4),
      },
    };
  } catch (err) {
    return { ok: false, reason: describeError(err) };
  }
}

function shorten(s: string) {
  return s.length > 90 ? s.slice(0, 87) + "…" : s;
}

export function describeError(err: unknown): string {
  if (err instanceof ContextDev.APIError) {
    const payload = err.error as { error_code?: string; message?: string } | undefined;
    if (payload?.error_code === "USAGE_EXCEEDED" || err.status === 402) {
      return "Context.dev credits exhausted (402 USAGE_EXCEEDED)";
    }
    if (err.status === 401) return "Context.dev API key rejected (401)";
    if (err.status === 429) return "Context.dev rate limit reached (429)";
    return shorten(`Context.dev ${err.status ?? ""} ${payload?.message ?? err.message}`.trim());
  }
  return err instanceof Error ? shorten(err.message) : "Unknown error";
}

export function isFatal(err: unknown) {
  return err instanceof ContextDev.APIError && (err.status === 401 || err.status === 402);
}
