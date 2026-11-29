import "server-only";
import { createHash } from "node:crypto";
import { contextErrorMessage, researchArtists, scrapeProduct, searchProducts, type Hit } from "./contextdev";
import { judge, moreIdeas, quickIdeas, readMusic, type Verdict } from "./llm";
import { guessCurrency, toCurrency } from "./money";
import { prettyDomain, verifyShopify } from "./shopify";
import { isShortLink, parseSpotifyLink, readSpotify, sourceFromText } from "./spotify";
import { MAX_GIFTS, type Gift, type MoreContext, type Reading, type Source, type StreamEvent, type Thread } from "./types";
import { domainOf, urlKey } from "./util";

type Emit = (e: StreamEvent) => void;

const SCRAPE_BUDGET = Number(process.env.SCRAPE_BUDGET ?? 120); // pages verified via Context.dev per batch (2 credits each)
const PER_IDEA_KEEP = 2; // gifts shown per idea
const PER_KIND_KEEP = 2; // gifts shown per kind of object (flask, table lamp…) per batch
const PER_KIND_TOTAL = 4; // …and across the whole feed
const PER_STORE_KEEP = 1; // gifts shown per shop per batch
const JUDGE_PER_IDEA = 8; // search results scored per idea
// Shops pricing in other currencies are usually far away and awkward to buy from.
const CURRENCIES = new Set(["USD", "GBP", "EUR", "CAD", "AUD", "NZD", "CHF", "SEK", "NOK", "DKK"]);
const MIN_SCORE = 7;
const MIN_USD = 8;
const MAX_USD = 260;

// ------------------------------------------------------------------ candidate ranking

const PRODUCT_PATH = /\/products?\/[^/]+|\/p\/[^/]+|\/item\/|\/shop\/[^/]+\/[^/]+|\.html?$/i;
const JUNK = /\b(best|top \d+|\d+ (gifts|ideas)|gift guide|ideas for|review|vs\.?|how to|wholesale|bulk|pack of \d{2,}|replacement|refill|spare|template|pattern pdf)\b/i;
const NEVER = /\b(vinyl|lp|cassette|cds?|headphones?|earbuds?|speakers?|turntable|record player|gift ?card|e-?gift|tickets?|band tee|tour tee|sample|swatch|deposit|custom order|shipping|insurance|warranty|subscription|digital download|download|pdf|svg|printable|wholesale|laserable|sublimation|blanks?)\b/i;

function rank(hit: Hit) {
  let path = "";
  try {
    path = new URL(hit.url).pathname;
  } catch {
    return -1;
  }
  if (!PRODUCT_PATH.test(path) || JUNK.test(hit.title) || NEVER.test(hit.title)) return -1;
  let s = { high: 3, medium: 2, low: 1 }[hit.relevance] ?? 1;
  if (/\/products\//.test(path)) s += 2;
  return s;
}

const shortId = (s: string) => createHash("sha1").update(s).digest("base64url").slice(0, 10);

function singular(word: string) {
  if (/(ss|sh|ch|x)es$/.test(word)) return word.slice(0, -2);
  return word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word;
}

/** "ribbed amber glass tumblers" -> "tumbler": the kind of object, used to keep the feed varied. */
function kindOf(query: string) {
  return singular(query.toLowerCase().trim().split(/\s+/).pop() ?? "");
}

/** The judge's category, normalised: "Incense Holders" -> "incense holder". */
function categoryKey(category: string) {
  const words = category.toLowerCase().replace(/[^a-z\s-]/g, "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "";
  words[words.length - 1] = singular(words[words.length - 1]);
  return words.slice(-2).join(" ");
}

/** Store name from metadata, else from a page title like "Brass Snuffer – Mercy Forest" when it matches the domain. */
function storeName(siteName: string | null, pageTitle: string, url: string) {
  const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const base = squash(domainOf(url).split(".")[0]);
  const fits = (s: string) => s.length >= 2 && s.length <= 32 && (squash(s).includes(base.slice(0, 5)) || base.includes(squash(s).slice(0, 5)));
  if (siteName && siteName.length <= 32) return siteName;
  const last = pageTitle.split(/\s+[|–—-]\s+/).pop()?.trim() ?? "";
  if (last !== pageTitle && fits(last)) return last;
  return prettyDomain(url);
}

/** The same product often turns up at several shops under slightly different titles. */
function titleWords(title: string) {
  return new Set(title.toLowerCase().replace(/[^a-z0-9s]/g, " ").split(/s+/).filter((w) => w.length > 2));
}
function overlap(a: Set<string>, b: Set<string>) {
  if (!a.size || !b.size) return 0;
  let n = 0;
  for (const w of a) if (b.has(w)) n++;
  return n / Math.min(a.size, b.size);
}

// ------------------------------------------------------------------ the hunt

/**
 * For every idea, as soon as it arrives:
 *   search -> the model scores the results from title + snippet -> only the
 *   best few get verified on the shop's own page -> each verified gift streams
 *   to the browser the moment it's confirmed.
 * Judging before verifying means we only pay to verify products we'd show.
 * `ideas` can be several promises (a fast first set and a slower, better set)
 * so searching starts as early as possible.
 */
async function hunt(source: Source, reading: Promise<Reading | null>, ideas: Promise<Thread[]>[], seenIn: string[], kindsIn: string[], budget: number, emit: Emit, signal: AbortSignal) {
  const started = Date.now();
  const seen = new Set(seenIn);
  const images = new Set<string>();
  const titles: Set<string>[] = [];
  const queries = new Set<string>();
  const perDomain = new Map<string, number>();
  const kindCount = new Map<string, number>();
  for (const k of kindsIn) kindCount.set(k, (kindCount.get(k) ?? 0) + 1);
  const kindsThisBatch = new Map<string, number>();
  const kinds: string[] = [];
  const used: string[] = [];
  let scrapes = 0;
  let found = 0;
  let checked = 0;
  let fatal: string | null = null;
  const stats = { hits: 0, passed: 0, verified: 0 };

  // An idea's second pick waits until a few other gifts have gone out, so two
  // similar things never land side by side in the grid.
  let shown = 0;
  const held: { gift: Gift; after: number }[] = [];
  const send = (gift: Gift) => {
    shown++;
    emit({ type: "gifts", gifts: [gift] });
    const ready = held.findIndex((h) => h.after <= shown);
    if (ready >= 0) send(held.splice(ready, 1)[0].gift);
  };

  /** Reserve a slot for this kind of object; false if the feed already has enough of them. */
  const reserveKind = (kind: string) => {
    if ((kindsThisBatch.get(kind) ?? 0) >= PER_KIND_KEEP || (kindCount.get(kind) ?? 0) >= PER_KIND_TOTAL) return false;
    kindsThisBatch.set(kind, (kindsThisBatch.get(kind) ?? 0) + 1);
    kindCount.set(kind, (kindCount.get(kind) ?? 0) + 1);
    return true;
  };
  const releaseKind = (kind: string) => {
    kindsThisBatch.set(kind, Math.max(0, (kindsThisBatch.get(kind) ?? 1) - 1));
    kindCount.set(kind, Math.max(0, (kindCount.get(kind) ?? 1) - 1));
  };

  const claimUrl = (url: string) => {
    const key = urlKey(url);
    const domain = domainOf(url);
    if (seen.has(key) || (perDomain.get(domain) ?? 0) >= PER_STORE_KEEP) return false;
    seen.add(key);
    perDomain.set(domain, (perDomain.get(domain) ?? 0) + 1);
    return true;
  };
  const releaseDomain = (url: string) => {
    const d = domainOf(url);
    perDomain.set(d, Math.max(0, (perDomain.get(d) ?? 1) - 1));
  };

  /** Checks the product page is real, in stock and sensibly priced. Returns the gift or null. */
  const verify = async (thread: Thread, hit: Hit, why: string): Promise<Gift | null> => {
    if (signal.aborted) return null;
    checked++;
    let g: Omit<Gift, "id" | "why" | "anchor" | "query"> | null = null;
    const v = await verifyShopify(hit.url);
    if (v.ok) {
      const p = v.product;
      const domain = domainOf(p.url);
      g = { url: p.url, store: p.store, domain, title: p.title, price: p.price, priceFrom: p.priceFrom, currency: p.currency ?? guessCurrency(domain), image: p.image, image2: p.image2, aspect: p.aspect };
    } else if (v.fallback && scrapes < SCRAPE_BUDGET) {
      // Couldn't read the shop directly (not Shopify, or it's rate limiting us): verify with Context.dev.
      scrapes++;
      const s = await scrapeProduct(hit.url);
      const domain = domainOf(hit.url);
      if (s?.price) {
        g = { url: hit.url, store: storeName(s.siteName, hit.title, hit.url), domain, title: s.title, price: s.price, priceFrom: false, currency: s.currency ?? guessCurrency(domain), image: s.images[0], image2: s.images[1] ?? null, aspect: 1 };
      }
    }
    if (!g || NEVER.test(g.title)) return null;
    if (!g.currency || !CURRENCIES.has(g.currency.toUpperCase())) return null;
    const usd = g.price != null ? toCurrency(g.price, g.currency, "USD") : null;
    if (usd != null && (usd < MIN_USD || usd > MAX_USD)) return null;
    const imgKey = g.image.replace(/\?.*$/, "");
    const words = titleWords(g.title);
    if (images.has(imgKey) || titles.some((t) => overlap(t, words) >= 0.75)) return null;
    images.add(imgKey);
    titles.push(words);
    stats.verified++;
    return { ...g, id: shortId(urlKey(g.url)), why, anchor: thread.anchor, query: thread.query };
  };

  const searchIdea = async (thread: Thread) => {
    const q = thread.query.toLowerCase();
    if (queries.has(q) || signal.aborted || found >= budget) return;
    queries.add(q);
    used.push(thread.query);

    let hits: Hit[] = [];
    try {
      hits = await searchProducts(thread.query);
    } catch (err) {
      fatal ??= contextErrorMessage(err);
      return;
    }
    const ranked = hits
      .map((h) => ({ h, s: rank(h) }))
      .filter((x) => x.s > 0 && !seen.has(urlKey(x.h.url)))
      .sort((a, b) => b.s - a.s)
      .slice(0, JUDGE_PER_IDEA)
      .map((x) => x.h);
    if (!ranked.length || signal.aborted) return;
    stats.hits += ranked.length;

    // Score the search results before spending anything on verifying them.
    let verdicts: Map<string, Verdict>;
    try {
      const r = await Promise.race([reading, new Promise<null>((res) => setTimeout(() => res(null), 50))]);
      verdicts = await judge(
        source,
        r,
        ranked.map((h, i) => ({ id: String(i), title: h.title, store: domainOf(h.url), description: h.description.slice(0, 220), idea: thread.query, ideaWhy: thread.why })),
      );
    } catch {
      verdicts = new Map(ranked.map((_, i) => [String(i), { score: MIN_SCORE, why: thread.why, category: kindOf(thread.query) }]));
    }
    const shortlist = ranked
      .map((h, i) => ({ h, v: verdicts.get(String(i)) }))
      .filter((x): x is { h: Hit; v: Verdict } => !!x.v && x.v.score >= MIN_SCORE)
      .sort((a, b) => b.v.score - a.v.score);
    stats.passed += shortlist.length;

    // Verify the best few in parallel, topping up from the shortlist if any fail.
    let kept = 0;
    let next = 0;
    const worker = async () => {
      while (kept < PER_IDEA_KEEP && next < shortlist.length && found < budget && !signal.aborted) {
        const { h, v } = shortlist[next++];
        const kind = categoryKey(v.category) || kindOf(thread.query);
        if (!claimUrl(h.url)) continue;
        if (!reserveKind(kind)) {
          releaseDomain(h.url);
          continue;
        }
        const gift = await verify(thread, h, v.why || thread.why);
        if (gift && kept < PER_IDEA_KEEP && found < budget) {
          kept++;
          found++;
          kinds.push(kind);
          if (kept === 1) send(gift);
          else held.push({ gift, after: shown + 6 });
        } else {
          releaseDomain(h.url);
          releaseKind(kind);
        }
      }
    };
    await Promise.all(Array.from({ length: PER_IDEA_KEEP }, worker));
  };

  let ideaCount = 0;
  await Promise.all(
    ideas.map(async (p) => {
      let threads: Thread[] = [];
      try {
        threads = await p;
      } catch {
        return;
      }
      ideaCount += threads.length;
      emit({ type: "status", text: `Searching shops for ${ideaCount} gift ideas` });
      await Promise.all(threads.map(searchIdea));
    }),
  );

  while (held.length) send(held.shift()!.gift);
  if (process.env.DEBUG_PIPELINE) console.log("[funnel]", JSON.stringify({ ideas: ideaCount, ...stats, checked, scrapes, found, ms: Date.now() - started }));
  if (!found && fatal) emit({ type: "error", message: fatal });
  emit({ type: "done", usedQueries: used, seen: [...seen].slice(-2500), kinds, found, ms: Date.now() - started });
}

// ------------------------------------------------------------------ entry points

export function looksLikeLink(input: string) {
  return !!parseSpotifyLink(input) || isShortLink(input) || /spotify\.(com|link)|spoti\.fi/i.test(input);
}

export async function startHunt(input: string, emit: Emit, signal: AbortSignal) {
  const source = looksLikeLink(input) ? await readSpotify(input) : sourceFromText(input);
  emit({ type: "source", source });
  emit({ type: "status", text: source.trackCount > 1 ? `Listening to ${source.trackCount} songs` : "Listening" });

  // Research runs alongside everything; it feeds the next rounds of ideas.
  const research = researchArtists(source).then((notes) => {
    if (notes) emit({ type: "notes", notes });
  });

  // A fast model gets the first searches going within seconds while the main
  // model writes the headline and the more considered ideas.
  const quick = quickIdeas(source);
  const main = readMusic(source).then((r) => {
    emit({ type: "reading", reading: r.reading });
    return r;
  });
  // If the main reading fails, the hunt still runs on the quick ideas.
  const reading = main.then((r) => r.reading).catch(() => null);
  const mainIdeas = main.then((r) => r.threads);

  await hunt(source, reading, [quick, mainIdeas], [], [], MAX_GIFTS, emit, signal);
  const r = await reading;
  if (!r) {
    emit({ type: "reading", reading: { title: source.name, summary: "", tags: [] } });
  }
  await Promise.race([research, new Promise((res) => setTimeout(res, 3000))]);
}

export async function continueHunt(ctx: MoreContext, emit: Emit, signal: AbortSignal) {
  emit({ type: "status", text: "Thinking of more ideas" });
  await hunt(ctx.source, Promise.resolve(ctx.reading), [moreIdeas(ctx.source, ctx.reading, ctx.notes, ctx.usedQueries, ctx.round)], ctx.seen, ctx.kinds ?? [], Math.max(0, MAX_GIFTS - (ctx.shown ?? 0)), emit, signal);
}
