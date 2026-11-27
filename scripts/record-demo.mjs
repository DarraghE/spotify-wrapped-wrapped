// Records the competition demo: a real Context.dev run for the "Dancehall Queen"
// playlist, saved as a stream of pipeline events in public/demo.json.
// /?demo=1 replays it in about a second, with no API keys and no credits.
//
//   node --env-file=.env.local scripts/record-demo.mjs
//
// No LLM is involved: the Gift DNA, queries, sections and the "why it matches"
// lines below are hand-written. Every product is found with Context.dev Search
// and verified by scraping its real page with Context.dev Scrape (formats.product).
import ContextDev from "context.dev";
import { writeFile } from "node:fs/promises";

const PER_QUERY = 3;
const BUDGET = 60;
const CURRENCY = "GBP";
const TO_GBP = { GBP: 1, USD: 0.79, EUR: 0.85, CAD: 0.57, AUD: 0.52 };

export const INPUT = {
  artists: ["Shenseea", "Spice", "Sean Paul", "Vybz Kartel", "Popcaan", "Shaggy", "Jada Kingdom"],
  tracks: ["Still Searching", "Soft Girl Era", "It Wasn't Me", "Hold You - Hold Yuh", "Murder She Wrote", "We Be Burnin'"],
  recipientName: "",
  budget: BUDGET,
  currency: CURRENCY,
  creativity: 40,
};

const SECTIONS = [
  { id: "gold", title: "Dripped in gold", blurb: "Dancehall queens never step out quiet." },
  { id: "session", title: "Sound system nights", blurb: "For the session that runs till sunrise." },
  { id: "yard", title: "Yard comforts", blurb: "Kingston heat, brought home." },
];

const QUERIES = [
  { query: "chunky gold hoop earrings", angle: "Big gold is the dancehall queen's crown", section: "gold", level: "familiar" },
  { query: "rhinestone sunglasses", angle: "Front-of-the-session shine, Shenseea style", section: "gold", level: "adjacent" },
  { query: "gold body shimmer oil", angle: "Glow under the sound-system lights", section: "gold", level: "adjacent" },
  { query: "satin bucket hat", angle: "Dancehall streetwear swagger from Kingston to London", section: "session", level: "familiar" },
  { query: "mini disco ball", angle: "Every bashment needs a little light show", section: "session", level: "lateral" },
  { query: "satin hair bonnet", angle: "Soft girl era, after the dance", section: "session", level: "adjacent" },
  { query: "jamaican jerk seasoning gift set", angle: "A taste of the yard food behind the riddims", section: "yard", level: "lateral" },
  { query: "scotch bonnet hot sauce", angle: "Heat as loud as a Spice verse", section: "yard", level: "lateral" },
];

const UNIVERSE = {
  artists: [
    { name: "Shenseea", genres: ["dancehall", "reggae fusion"], era: "2010s–2020s", influences: ["Lady Saw", "Spice"], movements: ["modern dancehall"], visualAesthetic: "glossy, bold, glam", imagery: ["gold", "neon", "stage lights"], places: ["Kingston", "Montego Bay"] },
    { name: "Spice", genres: ["dancehall"], era: "2000s–2020s", influences: ["Lady Saw"], movements: ["dancehall queen culture"], visualAesthetic: "colourful, theatrical", imagery: ["wigs", "costume", "sound systems"], places: ["Kingston", "Portmore"] },
    { name: "Sean Paul", genres: ["dancehall", "reggae fusion", "pop"], era: "2000s–2020s", influences: ["Super Cat", "Shabba Ranks"], movements: ["dancehall crossover"], visualAesthetic: "streetwear, sunshine", imagery: ["bucket hats", "beaches"], places: ["Kingston"] },
    { name: "Vybz Kartel", genres: ["dancehall"], era: "2000s–2020s", influences: ["Bounty Killer"], movements: ["Portmore Empire"], visualAesthetic: "flashy, gold", imagery: ["gold chains", "street"], places: ["Portmore"] },
    { name: "Popcaan", genres: ["dancehall"], era: "2010s–2020s", influences: ["Vybz Kartel"], movements: ["Unruly"], visualAesthetic: "relaxed luxury", imagery: ["sunsets", "yard"], places: ["Spanish Town"] },
  ],
  sharedThreads: ["Sound-system culture, bold style and Jamaican yard life", "Dancehall queens as the centre of the party"],
  sources: [],
  partial: false,
};

const DNA = {
  aestheticName: "Sound System Royalty",
  tagline: "Gold hoops, bass in the chest and a session that never ends.",
  universeSummary: "Dancehall from Kingston to the world: sound systems, riddims and queens running the dance. Loud style, warm nights and yard food after the party.",
  genres: ["dancehall", "reggae fusion", "bashment", "afrobeats"],
  eras: ["2000s", "2020s"],
  movements: ["sound-system culture", "dancehall queen culture"],
  touchstones: ["Kingston", "street dances", "gold chains", "scotch bonnet", "neon nights", "sound clash"],
  strands: [
    { label: "Materials", values: ["gold", "satin", "rhinestone"], weight: 90 },
    { label: "Light", values: ["neon", "stage lights", "sunset"], weight: 80 },
    { label: "Rituals", values: ["the session", "getting ready", "yard food"], weight: 75 },
    { label: "Places", values: ["Kingston", "the dance", "the yard"], weight: 70 },
    { label: "Textures", values: ["glossy", "shimmer", "heat"], weight: 65 },
  ],
  colourWords: ["sound-system gold", "Kingston green", "midnight black", "hot pink"],
  theme: {
    layout: "rave",
    displayFont: "anton",
    bodyFont: "spacegrotesk",
    shape: "waves",
    palette: { bg: "#0c0b08", surface: "#1a1810", ink: "#fff8e6", accent: "#ffcc00", accent2: "#00b34d" },
    shopName: "Bashment Boutique",
    shopTagline: "Gifts for the queen of the dance",
    heroWord: "BASHMENT",
  },
};

const EXCLUDED = /(^|\.)(spotify|youtube|reddit|pinterest|instagram|tiktok|facebook|amazon|ebay|wikipedia|etsy)\./i;
const PRODUCT_PATH = /\/(products?|p|item|items|listing|dp|buy)\/|[-_/]p\d{3,}|\.html?$|\/[a-z0-9-]+-\d{4,}(\/|$)/i;
const NON_PRODUCT = /\/(blog|news|journal|articles?|guides?|search|categor(y|ies)|collections\/[^/]+\/?$|tags?|about|reviews?)/i;
const host = (u) => new URL(u).hostname.replace(/^www\./, "");

const client = new ContextDev({ apiKey: process.env.CONTEXT_DEV_API_KEY, timeout: 70_000, maxRetries: 3 });
if (!process.env.CONTEXT_DEV_API_KEY) {
  console.error("CONTEXT_DEV_API_KEY missing. Run with: node --env-file=.env.local scripts/record-demo.mjs");
  process.exit(1);
}

const events = [];
const t0 = Date.now();
const emit = (e) => events.push({ at: Date.now() - t0, e });
let calls = 0;
let credits = 0;
let pagesChecked = 0;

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

function overBudget(price, currency) {
  const rate = TO_GBP[(currency ?? "").toUpperCase()];
  return price != null && rate != null && price * rate > BUDGET * 1.15;
}

async function verify(url, q, verified) {
  pagesChecked++;
  emit({ type: "checking", url, domain: host(url), queryId: q.id });
  try {
    const res = await client.web.scrape({
      url,
      formats: { product: true },
      productParams: { dedupeImages: true },
      sharedParams: { country: "GB" },
      timeoutOpts: { milliseconds: 25_000, behavior: "fail" },
      tags: ["spotify-wrapped-wrapped", "demo"],
    });
    calls++;
    credits += res.key_metadata?.credits_consumed ?? 0;
    const d = res.product?.data;
    if (!res.product?.success || !d?.isProductPage || !d.product?.name) return reject(url, "Not a product page");
    const p = d.product;
    if (p.availability === "out_of_stock" || p.availability === "discontinued") return reject(url, "Out of stock");
    const images = [p.imageUrl, ...(p.images ?? [])].filter((u, i, all) => typeof u === "string" && /^https?:\/\//.test(u) && all.indexOf(u) === i);
    if (!images.length) return reject(url, "No product image on page");
    const price = typeof p.price === "number" && p.price > 0 ? p.price : null;
    if (overBudget(price, p.currency)) return reject(url, `Over budget (${price} ${p.currency})`);
    const product = {
      id: `d${verified.length + 1}`,
      url,
      domain: host(url),
      name: p.name.trim().replace(/&quot;/g, "\"").replace(/&amp;/g, "&").replace(/^[#\s|·•–-]+/, ""),
      brand: p.brand ?? null,
      description: p.description ? String(p.description).slice(0, 400) : null,
      price,
      currency: p.currency ?? null,
      availability: p.availability ?? null,
      images: images.slice(0, 4),
      queryId: q.id,
      query: q.query,
      angle: q.angle,
      level: q.level,
      verifiedAt: new Date().toISOString(),
    };
    verified.push({ product, q });
    emit({ type: "verified", product });
    return true;
  } catch (err) {
    return reject(url, `Context.dev ${err?.status ?? ""} error`.trim());
  }
}

function reject(url, reason) {
  emit({ type: "rejected", url, domain: host(url), reason });
  return false;
}

async function runQuery(q, verified, seen) {
  emit({ type: "status", stage: "discover", message: `Searching for “${q.query}”` });
  const res = await client.web.search({
    query: `${q.query} inurl:products`,
    numResults: 20,
    languages: ["en"],
    descriptionMaxCharacters: 280,
    timeoutOpts: { milliseconds: 25_000, behavior: "return-partial" },
    tags: ["spotify-wrapped-wrapped", "demo"],
  });
  calls++;
  credits += res.key_metadata?.credits_consumed ?? 0;
  const ranked = (res.results ?? [])
    .map((r) => ({ r, s: score(r) }))
    .filter(({ r, s }) => s >= 3 && !seen.has(host(r.url)))
    .sort((a, b) => b.s - a.s)
    .map(({ r }) => r);
  emit({
    type: "search",
    queryId: q.id,
    query: q.query,
    resultCount: res.results?.length ?? 0,
    candidates: ranked.slice(0, 4).map((r) => ({ url: r.url, title: r.title, domain: host(r.url) })),
  });
  let found = 0;
  for (const r of ranked.slice(0, PER_QUERY * 2)) {
    if (found >= PER_QUERY) break;
    if (seen.has(host(r.url))) continue;
    seen.add(host(r.url)); // one product per shop across the whole demo
    if (await verify(r.url, q, verified)) found++;
  }
  console.log(`✓ ${q.query.padEnd(34)} +${found}`);
}

async function main() {
  emit({ type: "status", stage: "research", message: "Reading the Dancehall Queen playlist" });
  emit({ type: "research", universe: UNIVERSE });
  emit({ type: "status", stage: "dna", message: "Decoding their Gift DNA" });
  emit({ type: "dna", dna: DNA });
  const queries = QUERIES.map((q, i) => ({ id: `q${i + 1}`, query: q.query, angle: q.angle, level: q.level }));
  emit({ type: "queries", queries });

  const verified = [];
  const seen = new Set();
  // Two at a time keeps us inside the Free plan's rate limit.
  for (let i = 0; i < queries.length; i += 2) {
    await Promise.all(queries.slice(i, i + 2).map((q) => runQuery(q, verified, seen).catch((e) => console.warn(`✗ ${q.query}: ${e?.message}`))));
  }

  emit({ type: "status", stage: "curate", message: `Wrapping ${verified.length} verified finds` });
  const sectionOf = Object.fromEntries(QUERIES.map((q, i) => [`q${i + 1}`, q.section]));
  const products = verified.map(({ product, q }) => ({ ...product, connection: q.angle, sectionId: sectionOf[q.id] }));
  const sections = SECTIONS.filter((s) => products.some((p) => p.sectionId === s.id));
  emit({ type: "shop", shop: { sections, products } });
  emit({
    type: "done",
    stats: { contextCalls: calls, credits, searches: queries.length, pagesChecked, verified: verified.length, ms: Date.now() - t0 },
  });

  await writeFile(new URL("../public/demo.json", import.meta.url), JSON.stringify({ recordedAt: new Date().toISOString(), input: INPUT, events }, null, 1));
  console.log(`Saved public/demo.json: ${products.length} products, ${calls} calls, ${credits} credits, ${Math.round((Date.now() - t0) / 1000)}s`);
}

main();
