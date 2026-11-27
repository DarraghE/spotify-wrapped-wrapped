import "server-only";
import {
  describeError,
  isFatal,
  newMeter,
  researchMusic,
  scrapeProduct,
  searchWeb,
  type CallMeter,
  type SearchHit,
} from "./contextdev";
import { tasteLabels } from "./input";
import { instantPicks, hasCatalog } from "./instant";
import { curateShop, interpretMusic, planMoreQueries } from "./llm";
import type {
  CuratedProduct,
  DiscoveryQuery,
  GiftDNA,
  Level,
  ShopSection,
  StreamEvent,
  VerifiedProduct,
  WrapInput,
} from "./types";

type Emit = (e: StreamEvent) => void;

// ---------------------------------------------------------------- candidate ranking

const PRODUCT_PATH = /\/(products?|p|item|items|listing|listings|shop\/[^/]+\/[^/]+|dp|buy|store\/[^/]+)\/|[-_/]p\d{3,}|\.html?$|\/[a-z0-9-]+-\d{4,}(\/|$)/i;
const NON_PRODUCT_PATH = /\/(blog|blogs\/[^/]+$|news|journal|article|articles|guide|guides|search|category|categories|collections\/[^/]+\/?$|c\/|tag|tags|stories|story|about|wiki|forum|review|reviews|best-|top-\d+)/i;

export function domainOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function candidateScore(hit: SearchHit): number {
  let u: URL;
  try {
    u = new URL(hit.url);
  } catch {
    return -1;
  }
  const path = u.pathname;
  if (path === "/" || path === "") return -1;
  let score = { high: 3, medium: 2, low: 1 }[hit.relevance] ?? 1;
  if (PRODUCT_PATH.test(path)) score += 4;
  if (/collections\/[^/]+\/products\//i.test(path)) score += 1;
  if (NON_PRODUCT_PATH.test(path) && !/\/products?\//i.test(path)) score -= 5;
  if (/\b(best|top \d+|gift guide|ideas|\d+ gifts)\b/i.test(hit.title)) score -= 4;
  if (/[£$€]\s?\d/.test(hit.description) || /\b(add to (cart|basket)|in stock|free shipping)\b/i.test(hit.description)) score += 2;
  return score;
}

function rankCandidates(hits: SearchHit[], seen: Set<string>): SearchHit[] {
  return hits
    .map((h) => ({ h, s: candidateScore(h) }))
    .filter(({ h, s }) => s >= 3 && !seen.has(normalizeUrl(h.url)))
    .sort((a, b) => b.s - a.s)
    .map(({ h }) => h);
}

function normalizeUrl(url: string) {
  try {
    const u = new URL(url);
    return (u.hostname.replace(/^www\./, "") + u.pathname).replace(/\/$/, "").toLowerCase();
  } catch {
    return url;
  }
}

// ---------------------------------------------------------------- verification

const OBVIOUS = /\b(vinyl|lp|cassette|cd|headphones?|earbuds?|speaker|turntable|gift ?card|e-?gift|ticket)\b/i;

function guardProduct(input: WrapInput, p: { name: string; price: number | null; currency: string | null }): string | null {
  const lname = p.name.toLowerCase();
  for (const a of input.artists) {
    const al = a.toLowerCase().trim();
    if (al.length >= 4 && lname.includes(al)) return "Artist merch — too obvious";
  }
  if (OBVIOUS.test(p.name)) return "Too obvious for this shop";
  if (input.budget && p.price != null && p.currency?.toUpperCase() === input.currency && p.price > input.budget * 1.15) {
    return `Over budget (${p.price} ${p.currency})`;
  }
  return null;
}

interface DiscoverContext {
  input: WrapInput;
  meter: CallMeter;
  emit: Emit;
  seen: Set<string>;
  perDomain: Map<string, number>;
  verified: VerifiedProduct[];
  stats: { searches: number; pagesChecked: number };
  maxScrapes: number;
  scrapes: number;
  fatal: string | null;
}

async function verify(ctx: DiscoverContext, hit: SearchHit, q: DiscoveryQuery) {
  const url = hit.url;
  const domain = domainOf(url);
  ctx.scrapes++;
  ctx.stats.pagesChecked++;
  ctx.emit({ type: "checking", url, domain, queryId: q.id });
  const res = await scrapeProduct(url, ctx.input.currency, ctx.meter);
  if (!res.ok) {
    ctx.perDomain.set(domain, Math.max(0, (ctx.perDomain.get(domain) ?? 1) - 1));
    ctx.emit({ type: "rejected", url, domain, reason: res.reason });
    if (/credits exhausted|key rejected/.test(res.reason)) ctx.fatal = res.reason;
    return;
  }
  const guard = guardProduct(ctx.input, res.product);
  if (guard) {
    ctx.perDomain.set(domain, Math.max(0, (ctx.perDomain.get(domain) ?? 1) - 1));
    ctx.emit({ type: "rejected", url, domain, reason: guard });
    return;
  }
  const product: VerifiedProduct = {
    id: `p${ctx.verified.length + 1}-${Math.random().toString(36).slice(2, 6)}`,
    url,
    domain,
    ...res.product,
    queryId: q.id,
    query: q.query,
    angle: q.angle,
    level: q.level,
    verifiedAt: new Date().toISOString(),
  };
  ctx.verified.push(product);
  ctx.emit({ type: "verified", product });
}

function canSchedule(ctx: DiscoverContext, hit: SearchHit) {
  if (ctx.fatal || ctx.scrapes >= ctx.maxScrapes) return false;
  const key = normalizeUrl(hit.url);
  if (ctx.seen.has(key)) return false;
  const domain = domainOf(hit.url);
  if ((ctx.perDomain.get(domain) ?? 0) >= 2) return false;
  ctx.seen.add(key);
  ctx.perDomain.set(domain, (ctx.perDomain.get(domain) ?? 0) + 1);
  return true;
}

async function discover(ctx: DiscoverContext, queries: DiscoveryQuery[], target: number, firstPassPerQuery: number) {
  const leftovers: { q: DiscoveryQuery; hits: SearchHit[] }[] = [];

  // Every query searches concurrently; each starts verifying its best
  // candidates as soon as its own results land.
  await Promise.all(
    queries.map(async (q) => {
      let hits: SearchHit[] = [];
      try {
        hits = await searchWeb(q.query, ctx.meter);
      } catch (err) {
        if (isFatal(err)) ctx.fatal = describeError(err);
        ctx.emit({ type: "search", queryId: q.id, query: q.query, resultCount: 0, candidates: [] });
        return;
      }
      ctx.stats.searches++;
      const ranked = rankCandidates(hits, ctx.seen);
      ctx.emit({
        type: "search",
        queryId: q.id,
        query: q.query,
        resultCount: hits.length,
        candidates: ranked.slice(0, 4).map((h) => ({ url: h.url, title: h.title, domain: domainOf(h.url) })),
      });
      const now: SearchHit[] = [];
      const rest: SearchHit[] = [];
      for (const h of ranked) {
        if (now.length < firstPassPerQuery && canSchedule(ctx, h)) now.push(h);
        else rest.push(h);
      }
      leftovers.push({ q, hits: rest });
      await Promise.all(now.map((h) => verify(ctx, h, q)));
    }),
  );

  // Backfill round-robin across queries until we have enough verified gifts.
  let round = 0;
  while (ctx.verified.length < target && !ctx.fatal && ctx.scrapes < ctx.maxScrapes && round < 4) {
    const batch: { h: SearchHit; q: DiscoveryQuery }[] = [];
    const need = Math.min(target - ctx.verified.length + 2, ctx.maxScrapes - ctx.scrapes);
    for (const l of leftovers) {
      if (batch.length >= need) break;
      while (l.hits.length) {
        const h = l.hits.shift()!;
        if (canSchedule(ctx, h)) {
          batch.push({ h, q: l.q });
          break;
        }
      }
    }
    if (!batch.length) break;
    await Promise.all(batch.map(({ h, q }) => verify(ctx, h, q)));
    round++;
  }
}

// ---------------------------------------------------------------- curation glue

function assemble(
  products: VerifiedProduct[],
  curated: { sections: ShopSection[]; picks: { productId: string; sectionId: string; connection: string }[] },
  fallbackSectionId: string,
): CuratedProduct[] {
  const byId = new Map(products.map((p) => [p.id, p]));
  const sectionIds = new Set(curated.sections.map((s) => s.id));
  const used = new Set<string>();
  const out: CuratedProduct[] = [];
  for (const pick of curated.picks) {
    const p = byId.get(pick.productId);
    if (!p || used.has(p.id)) continue;
    used.add(p.id);
    out.push({
      ...p,
      connection: pick.connection,
      sectionId: sectionIds.has(pick.sectionId) ? pick.sectionId : fallbackSectionId,
    });
  }
  return out;
}

function stripEmpty(sections: ShopSection[], products: CuratedProduct[]) {
  return sections.filter((s) => products.some((p) => p.sectionId === s.id));
}

// ---------------------------------------------------------------- entry points

export async function runWrap(input: WrapInput, emit: Emit) {
  const started = Date.now();
  const meter = newMeter();

  // Instant picks from the pre-verified catalog: no API calls, first cards in <1s.
  if (hasCatalog()) emit({ type: "instant", products: instantPicks(input), basis: "artists" });

  // Research runs in the background for the story; nothing below waits for it.
  const labels = tasteLabels(input);
  emit({ type: "status", stage: "research", message: `Context.dev is researching ${labels.slice(0, 3).join(", ")}${labels.length > 3 ? "…" : ""}` });
  const research = researchMusic(input.artists, input.tracks, input.vibe, meter)
    .then((universe) => {
      if (universe.artists.length || universe.sharedThreads.length) emit({ type: "research", universe });
    })
    .catch(() => {
      /* research is decoration now; the pipeline does not depend on it */
    });

  emit({ type: "status", stage: "dna", message: "Decoding their Gift DNA" });
  let dna: GiftDNA;
  let queries: DiscoveryQuery[];
  try {
    ({ dna, queries } = await interpretMusic(input, null));
  } catch (err) {
    emit({ type: "error", message: `Interpretation failed: ${err instanceof Error ? err.message : "unknown error"}` });
    return;
  }
  emit({ type: "dna", dna });
  // Re-rank the instant picks with the richer Gift DNA.
  if (hasCatalog()) emit({ type: "instant", products: instantPicks(input, { dna }), basis: "dna" });
  emit({ type: "queries", queries });

  emit({ type: "status", stage: "discover", message: `Searching the web for ${queries.length} kinds of gift` });
  const ctx: DiscoverContext = {
    input,
    meter,
    emit,
    seen: new Set(),
    perDomain: new Map(),
    verified: [],
    stats: { searches: 0, pagesChecked: 0 },
    maxScrapes: Number(process.env.MAX_PRODUCT_PAGES ?? 26),
    scrapes: 0,
    fatal: null,
  };
  await discover(ctx, queries, 14, 3);

  if (!ctx.verified.length) {
    emit({ type: "error", message: ctx.fatal ?? "No product pages could be verified this time. Try again or nudge the creativity slider." });
    return;
  }

  emit({ type: "status", stage: "curate", message: `Wrapping ${ctx.verified.length} verified finds` });
  let products: CuratedProduct[];
  let sections: ShopSection[];
  try {
    const curated = await curateShop(input, dna, ctx.verified, { min: Math.min(8, ctx.verified.length), max: 15 });
    sections = curated.sections.length ? curated.sections : [{ id: "all", title: "The haul", blurb: dna.tagline }];
    products = assemble(ctx.verified, curated, sections[0].id);
  } catch {
    sections = [{ id: "all", title: "The haul", blurb: dna.tagline }];
    products = ctx.verified.slice(0, 15).map((p) => ({ ...p, connection: p.angle, sectionId: "all" }));
  }
  if (!products.length) products = ctx.verified.slice(0, 15).map((p) => ({ ...p, connection: p.angle, sectionId: sections[0].id }));

  emit({ type: "shop", shop: { sections: stripEmpty(sections, products), products } });
  await research; // so its credits land in the stats; it has normally finished long ago
  emit({
    type: "done",
    stats: {
      contextCalls: meter.calls,
      credits: meter.credits,
      searches: ctx.stats.searches,
      pagesChecked: ctx.stats.pagesChecked,
      verified: ctx.verified.length,
      ms: Date.now() - started,
    },
  });
}

export async function runMore(
  input: WrapInput,
  dna: GiftDNA,
  level: Level,
  existing: { urls: string[]; queries: string[]; sections: ShopSection[] },
  emit: Emit,
) {
  const started = Date.now();
  const meter = newMeter();
  emit({ type: "status", stage: "discover", message: `Hunting for ${level} gifts` });

  let queries: DiscoveryQuery[];
  try {
    queries = await planMoreQueries(input, dna, level, existing.queries);
  } catch (err) {
    emit({ type: "error", message: err instanceof Error ? err.message : "Could not plan new searches" });
    return;
  }
  emit({ type: "queries", queries });

  const ctx: DiscoverContext = {
    input,
    meter,
    emit,
    seen: new Set(existing.urls.map(normalizeUrl)),
    perDomain: new Map(),
    verified: [],
    stats: { searches: 0, pagesChecked: 0 },
    maxScrapes: 10,
    scrapes: 0,
    fatal: null,
  };
  for (const u of existing.urls) {
    const d = domainOf(u);
    ctx.perDomain.set(d, (ctx.perDomain.get(d) ?? 0) + 1);
  }
  await discover(ctx, queries, 5, 2);

  if (!ctx.verified.length) {
    emit({ type: "error", message: ctx.fatal ?? "No new product pages verified at this level. Try again." });
    return;
  }

  emit({ type: "status", stage: "curate", message: "Wrapping the new finds" });
  let products: CuratedProduct[];
  let sections: ShopSection[] = existing.sections;
  try {
    const curated = await curateShop(input, dna, ctx.verified, {
      min: Math.min(3, ctx.verified.length),
      max: 6,
      existingSections: existing.sections,
    });
    const known = new Map(existing.sections.map((s) => [s.id, s]));
    sections = [...existing.sections, ...curated.sections.filter((s) => !known.has(s.id))];
    products = assemble(ctx.verified, { ...curated, sections }, sections[0]?.id ?? "all");
  } catch {
    products = ctx.verified.map((p) => ({ ...p, connection: p.angle, sectionId: sections[0]?.id ?? "all" }));
  }

  emit({ type: "more", sections, products, level });
  emit({
    type: "done",
    stats: {
      contextCalls: meter.calls,
      credits: meter.credits,
      searches: ctx.stats.searches,
      pagesChecked: ctx.stats.pagesChecked,
      verified: ctx.verified.length,
      ms: Date.now() - started,
    },
  });
}
