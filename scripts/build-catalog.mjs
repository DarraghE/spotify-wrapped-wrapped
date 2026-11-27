// Builds data/catalog.json: a small pre-verified product catalog used for
// instant first picks while the live pipeline runs.
//
//   node --env-file=.env.local scripts/build-catalog.mjs [--per 4] [--country GB] [--only cosy,vintage]
//
// Every product comes from a real page scraped with Context.dev
// (formats.product). Re-running skips queries already in the catalog, so it
// is safe to stop and resume. Rough cost: ~1 search + ~5 scrapes per query.
import ContextDev from "context.dev";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith("--") ? [...acc, [a.slice(2), all[i + 1]]] : acc), []),
);
const PER_QUERY = Number(args.per ?? 4);
const COUNTRY = String(args.country ?? "GB").toUpperCase();
const ONLY = args.only ? new Set(String(args.only).split(",")) : null;
const CONCURRENCY = Math.max(1, Number(process.env.CONTEXT_DEV_MAX_CONCURRENCY ?? 3));
const OUT = new URL("../data/catalog.json", import.meta.url);

/** Seed queries, each tagged with the vibes it is meant to cover. Never merch or music hardware (matches the app's rules). */
const SEEDS = [
  ["chunky knit wool blanket", ["cosy", "earthy"]],
  ["beeswax pillar candle", ["cosy", "earthy", "romantic"]],
  ["vintage brass desk lamp", ["vintage", "nostalgic"]],
  ["mushroom table lamp", ["vintage", "playful", "cosy"]],
  ["35mm film point and shoot camera", ["analog", "nostalgic", "vintage"]],
  ["leather bound journal", ["analog", "vintage", "artsy"]],
  ["fountain pen gift set", ["analog", "vintage", "jazzy"]],
  ["minimalist stoneware vase", ["minimalist", "earthy"]],
  ["linen tote bag", ["minimalist", "earthy"]],
  ["photo album linen cover", ["nostalgic", "analog"]],
  ["black ceramic incense holder", ["dark", "minimalist", "nocturnal"]],
  ["galaxy star projector night light", ["nocturnal", "dreamy", "techy"]],
  ["pressed flower frame", ["romantic", "earthy", "artsy"]],
  ["rose quartz trinket dish", ["romantic", "dreamy"]],
  ["enamel camping mug", ["outdoorsy", "vintage"]],
  ["hand carved wooden spoon", ["earthy", "outdoorsy"]],
  ["terracotta planter", ["earthy", "minimalist"]],
  ["mechanical keyboard keycaps", ["techy", "playful"]],
  ["custom led neon sign", ["techy", "nocturnal", "glam"]],
  ["chrome heart sunglasses", ["glam", "playful"]],
  ["holographic makeup bag", ["glam", "playful", "dreamy"]],
  ["watercolor paint set", ["artsy", "dreamy"]],
  ["velvet cushion cover", ["jazzy", "romantic", "glam"]],
  ["crystal whiskey glass set", ["jazzy", "nocturnal"]],
  ["silk eye mask", ["dreamy", "romantic", "nocturnal"]],
  ["concrete desk planter", ["minimalist", "techy", "dark"]],
  ["vintage style alarm clock", ["vintage", "analog", "nostalgic"]],
  ["hiking day pack", ["outdoorsy"]],
];

const EXCLUDED = /(^|\.)(spotify|youtube|reddit|pinterest|instagram|tiktok|facebook|amazon|ebay|wikipedia|etsy)\./i;
const PRODUCT_PATH = /\/(products?|p|item|items|listing|dp|buy)\/|[-_/]p\d{3,}|\.html?$|\/[a-z0-9-]+-\d{4,}(\/|$)/i;
const NON_PRODUCT = /\/(blog|news|journal|articles?|guides?|search|categor(y|ies)|collections\/[^/]+\/?$|tags?|about|reviews?)/i;

const client = new ContextDev({ apiKey: process.env.CONTEXT_DEV_API_KEY, timeout: 70_000, maxRetries: 3 });
if (!process.env.CONTEXT_DEV_API_KEY) {
  console.error("CONTEXT_DEV_API_KEY missing. Run with: node --env-file=.env.local scripts/build-catalog.mjs");
  process.exit(1);
}

let active = 0;
const waiting = [];
async function limit(fn) {
  if (active >= CONCURRENCY) await new Promise((r) => waiting.push(r));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    waiting.shift()?.();
  }
}

let credits = 0;
const host = (u) => new URL(u).hostname.replace(/^www\./, "");
const norm = (u) => {
  try {
    const x = new URL(u);
    return (host(u) + x.pathname).replace(/\/$/, "").toLowerCase();
  } catch {
    return u;
  }
};

function score(r) {
  let path;
  try {
    path = new URL(r.url).pathname;
  } catch {
    return -1;
  }
  if (path === "/" || EXCLUDED.test(host(r.url))) return -1;
  let s = 0;
  if (PRODUCT_PATH.test(path)) s += 4;
  if (NON_PRODUCT.test(path) && !/\/products?\//i.test(path)) s -= 5;
  if (/\b(best|top \d+|gift guide|ideas)\b/i.test(r.title ?? "")) s -= 4;
  if (/[£$€]\s?\d/.test(r.description ?? "")) s += 2;
  return s;
}

async function scrape(url) {
  const res = await limit(() =>
    client.web.scrape({
      url,
      formats: { product: true },
      productParams: { dedupeImages: true },
      sharedParams: { country: COUNTRY },
      timeoutOpts: { milliseconds: 25_000, behavior: "fail" },
      tags: ["spotify-wrapped-wrapped", "catalog"],
    }),
  );
  credits += res.key_metadata?.credits_consumed ?? 0;
  const d = res.product?.data;
  if (!res.product?.success || !d?.isProductPage || !d.product?.name) return null;
  const p = d.product;
  if (p.availability === "out_of_stock" || p.availability === "discontinued") return null;
  const images = [p.imageUrl, ...(p.images ?? [])].filter((u, i, all) => typeof u === "string" && /^https?:\/\//.test(u) && all.indexOf(u) === i);
  if (!images.length) return null;
  return {
    name: p.name.trim(),
    brand: p.brand ?? null,
    description: p.description ? String(p.description).slice(0, 400) : null,
    price: typeof p.price === "number" && p.price > 0 ? p.price : null,
    currency: p.currency ?? null,
    availability: p.availability ?? null,
    images: images.slice(0, 4),
    category: p.category ?? null,
    tags: Array.isArray(p.tags) ? p.tags.slice(0, 12).map(String) : [],
  };
}

async function runSeed([query, vibes], catalog, seen) {
  const res = await limit(() =>
    client.web.search({
      query: `${query} inurl:products`,
      numResults: 20,
      languages: ["en"],
      descriptionMaxCharacters: 280,
      timeoutOpts: { milliseconds: 25_000, behavior: "return-partial" },
      tags: ["spotify-wrapped-wrapped", "catalog"],
    }),
  );
  credits += res.key_metadata?.credits_consumed ?? 0;
  const perDomain = new Map();
  const ranked = (res.results ?? [])
    .map((r) => ({ r, s: score(r) }))
    .filter(({ r, s }) => s >= 3 && !seen.has(norm(r.url)))
    .sort((a, b) => b.s - a.s)
    .map(({ r }) => r)
    .filter((r) => {
      const d = host(r.url);
      perDomain.set(d, (perDomain.get(d) ?? 0) + 1);
      return perDomain.get(d) <= 1;
    });

  let found = 0;
  const MAX_ATTEMPTS = PER_QUERY * 2; // caps credits per query when pages fail
  for (let i = 0; i < Math.min(ranked.length, MAX_ATTEMPTS) && found < PER_QUERY; ) {
    const batch = ranked.slice(i, Math.min(i + (PER_QUERY - found), MAX_ATTEMPTS));
    i += batch.length;
    const results = await Promise.all(batch.map((r) => scrape(r.url).catch(() => null)));
    results.forEach((p, j) => {
      if (!p) return;
      const url = batch[j].url;
      seen.add(norm(url));
      catalog.products.push({ id: `c${catalog.products.length + 1}`, url, domain: host(url), seedQuery: query, seedVibes: vibes, ...p });
      found++;
    });
  }
  catalog.queriesDone.push(query);
  console.log(`✓ ${query.padEnd(36)} +${found}  (total ${catalog.products.length}, credits so far ${credits})`);
}

async function main() {
  let catalog = { builtAt: null, country: COUNTRY, queriesDone: [], products: [] };
  try {
    catalog = JSON.parse(await readFile(OUT, "utf8"));
  } catch {
    /* first run */
  }
  const seen = new Set(catalog.products.map((p) => norm(p.url)));
  const todo = SEEDS.filter(([q, v]) => !catalog.queriesDone.includes(q) && (!ONLY || v.some((x) => ONLY.has(x))));
  console.log(`${todo.length} queries to run, ${PER_QUERY} products each, concurrency ${CONCURRENCY}, country ${COUNTRY}`);
  await mkdir(new URL("../data/", import.meta.url), { recursive: true });

  for (const seed of todo) {
    try {
      await runSeed(seed, catalog, seen);
    } catch (err) {
      console.warn(`✗ ${seed[0]}: ${err?.status ?? ""} ${err?.message ?? err}`);
      if (err?.status === 401 || err?.status === 402) break;
    }
    catalog.builtAt = new Date().toISOString();
    await writeFile(OUT, JSON.stringify(catalog, null, 2));
  }
  console.log(`Done: ${catalog.products.length} products in data/catalog.json, ${credits} credits used this run.`);
}

main();
