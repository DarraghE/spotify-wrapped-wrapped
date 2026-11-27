import "server-only";
import catalogJson from "../../data/catalog.json";
import type { CuratedProduct, GiftDNA, WrapInput } from "./types";

/**
 * Instant picks: rule-based matching against a pre-verified catalog
 * (data/catalog.json, built by scripts/build-catalog.mjs). No API calls, so
 * the first cards appear in well under a second while the live pipeline runs.
 *
 * 1. Music -> weighted vibe profile (artist table, later refined by Gift DNA text).
 * 2. Product -> vibe tags (seed vibes + keywords in its name/description/tags).
 * 3. score = 0.75 * cosine(profile, product) + 0.25 * budgetFit.
 * 4. Greedy pick with penalties for repeating an object type or a shop.
 */

interface CatalogProduct {
  id: string;
  url: string;
  domain: string;
  name: string;
  brand: string | null;
  description: string | null;
  price: number | null;
  currency: string | null;
  availability: string | null;
  images: string[];
  tags?: string[];
  category?: string | null;
  seedQuery: string;
  seedVibes: string[];
}

const catalog = catalogJson as unknown as { builtAt: string | null; products: CatalogProduct[] };

type Profile = Record<string, number>;

/** Vibe -> words that signal it, in product text or in Gift DNA text. */
const VIBE_WORDS: Record<string, string[]> = {
  cosy: ["cosy", "cozy", "knit", "wool", "blanket", "candle", "warm", "fireside", "cabin", "hygge", "woodsmoke"],
  vintage: ["vintage", "retro", "brass", "antique", "classic", "70s", "60s", "80s", "heritage", "mid-century"],
  analog: ["analog", "analogue", "film", "35mm", "camera", "notebook", "journal", "pen", "paper", "typewriter", "tape"],
  nostalgic: ["nostalgic", "nostalgia", "memory", "memories", "album", "polaroid", "childhood", "youth", "longing"],
  minimalist: ["minimal", "minimalist", "clean", "simple", "stoneware", "linen", "scandi", "monochrome", "quiet", "sparse"],
  earthy: ["earthy", "natural", "wood", "wooden", "clay", "terracotta", "ceramic", "folk", "handmade", "forest", "botanical"],
  outdoorsy: ["outdoor", "camping", "hiking", "trail", "mountain", "enamel", "pack", "wilderness", "nature", "campfire"],
  dark: ["dark", "black", "gothic", "goth", "shadow", "noir", "post-punk", "industrial", "concrete", "melancholy"],
  nocturnal: ["night", "nocturnal", "late night", "midnight", "moon", "star", "neon", "4am", "after hours", "lounge"],
  dreamy: ["dream", "dreamy", "ethereal", "haze", "shoegaze", "silk", "celestial", "galaxy", "soft", "pastel", "ambient"],
  romantic: ["romantic", "romance", "love", "rose", "flower", "floral", "velvet", "heart", "tender", "poetic"],
  techy: ["tech", "electronic", "synth", "led", "keyboard", "digital", "circuit", "idm", "techno", "glitch", "future"],
  glam: ["glam", "glitter", "chrome", "sparkle", "holographic", "metallic", "disco", "hyperpop", "shiny", "camp"],
  playful: ["playful", "fun", "colourful", "colorful", "quirky", "toy", "bubble", "pop", "candy", "chaos"],
  artsy: ["art", "artsy", "paint", "watercolor", "watercolour", "sketch", "zine", "print", "gallery", "avant-garde"],
  jazzy: ["jazz", "soul", "neo-soul", "whiskey", "velvet", "smoke", "fountain pen", "lounge", "blue note", "swing"],
};

const VIBE_LABEL: Record<string, string> = {
  cosy: "cosy",
  vintage: "vintage",
  analog: "analogue",
  nostalgic: "nostalgic",
  minimalist: "minimalist",
  earthy: "earthy",
  outdoorsy: "outdoorsy",
  dark: "darker",
  nocturnal: "late-night",
  dreamy: "dreamy",
  romantic: "romantic",
  techy: "electronic",
  glam: "glam",
  playful: "playful",
  artsy: "artistic",
  jazzy: "smoky, jazzy",
};

/** Known artists -> vibes, so the very first picks are personal before any AI runs. */
const ARTIST_VIBES: Record<string, string[]> = {
  "bon iver": ["cosy", "earthy", "outdoorsy", "dreamy"],
  hozier: ["earthy", "romantic", "dark"],
  "phoebe bridgers": ["dreamy", "nostalgic", "dark"],
  "fleet foxes": ["outdoorsy", "earthy", "vintage"],
  "sufjan stevens": ["dreamy", "artsy", "earthy"],
  "aphex twin": ["techy", "dark", "playful"],
  bicep: ["techy", "nocturnal"],
  "four tet": ["techy", "dreamy", "minimalist"],
  burial: ["nocturnal", "dark", "minimalist"],
  "jamie xx": ["nocturnal", "techy", "nostalgic"],
  "nina simone": ["jazzy", "romantic", "vintage"],
  "bill evans": ["jazzy", "minimalist", "vintage"],
  "d'angelo": ["jazzy", "romantic", "nocturnal"],
  "erykah badu": ["jazzy", "earthy", "artsy"],
  "miles davis": ["jazzy", "nocturnal", "vintage"],
  "charli xcx": ["glam", "playful", "nocturnal"],
  sophie: ["glam", "techy", "artsy"],
  "100 gecs": ["playful", "glam", "techy"],
  "caroline polachek": ["dreamy", "glam", "artsy"],
  "frank ocean": ["nostalgic", "minimalist", "nocturnal", "dreamy"],
  "the smiths": ["vintage", "dark", "romantic", "nostalgic"],
  "mac demarco": ["vintage", "analog", "playful", "cosy"],
  radiohead: ["dark", "techy", "artsy", "minimalist"],
  "arctic monkeys": ["vintage", "nocturnal", "dark"],
  "taylor swift": ["romantic", "nostalgic", "cosy"],
  "lana del rey": ["vintage", "romantic", "dreamy"],
  "billie eilish": ["dark", "minimalist", "dreamy"],
  "tame impala": ["dreamy", "vintage", "playful"],
  "the cure": ["dark", "romantic", "nostalgic"],
  "beach house": ["dreamy", "nocturnal", "nostalgic"],
  "mitski": ["romantic", "dark", "artsy"],
  "tyler, the creator": ["playful", "vintage", "artsy"],
  "kendrick lamar": ["artsy", "dark", "minimalist"],
  sza: ["romantic", "dreamy", "nocturnal"],
  "the weeknd": ["nocturnal", "dark", "glam"],
  "daft punk": ["techy", "glam", "nocturnal"],
  "fleetwood mac": ["vintage", "romantic", "nostalgic"],
  "the beatles": ["vintage", "nostalgic", "playful"],
  "joni mitchell": ["earthy", "artsy", "vintage"],
  "boygenius": ["dreamy", "nostalgic", "earthy"],
  "clairo": ["cosy", "nostalgic", "minimalist"],
  "king krule": ["dark", "nocturnal", "jazzy"],
  "bjork": ["artsy", "techy", "earthy"],
  "björk": ["artsy", "techy", "earthy"],
};

const FALLBACK: Profile = { cosy: 0.6, vintage: 0.6, artsy: 0.5, minimalist: 0.5, analog: 0.4 };

const escape = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Whole-word matchers, so "led" does not match "knitted". */
const VIBE_RE = Object.fromEntries(
  Object.entries(VIBE_WORDS).map(([v, ws]) => [v, ws.map((w) => new RegExp(`(^|[^a-z0-9])${escape(w)}s?([^a-z0-9]|$)`, "i"))]),
);

function tagText(text: string, weight: number, into: Profile) {
  for (const [vibe, res] of Object.entries(VIBE_RE)) {
    const hits = res.filter((re) => re.test(text)).length;
    if (hits) into[vibe] = (into[vibe] ?? 0) + weight * Math.min(hits, 3);
  }
  return into;
}

function profileFromInput(input: WrapInput): Profile {
  const p: Profile = {};
  for (const a of input.artists) {
    (ARTIST_VIBES[a.toLowerCase().trim()] ?? []).forEach((v, i) => {
      p[v] = (p[v] ?? 0) + 1 - i * 0.15;
    });
  }
  tagText(input.tracks.join(" "), 0.3, p);
  if (input.vibe) tagText(input.vibe, 1, p); // "Their taste in their own words"
  return Object.keys(p).length ? p : { ...FALLBACK };
}

function profileFromDna(dna: GiftDNA, base: Profile): Profile {
  const text = [
    dna.aestheticName,
    dna.tagline,
    ...dna.genres,
    ...dna.eras,
    ...dna.movements,
    ...dna.touchstones,
    ...dna.colourWords,
    ...dna.strands.flatMap((s) => s.values),
  ].join(" ");
  const p: Profile = {};
  // Keep the artist table as a prior, but let the DNA dominate.
  for (const [k, v] of Object.entries(base)) p[k] = v * 0.5;
  return tagText(text, 1, p);
}

function productVibes(p: CatalogProduct): Profile {
  const v: Profile = {};
  for (const s of p.seedVibes) v[s] = 1;
  return tagText([p.name, p.description ?? "", ...(p.tags ?? []), p.category ?? ""].join(" "), 0.4, v);
}

function cosine(a: Profile, b: Profile) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[k] ?? 0;
    const y = b[k] ?? 0;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/** Rough GBP value of one unit, only for budget filtering of instant picks (prices shown stay as scraped). */
const TO_GBP: Record<string, number> = { GBP: 1, USD: 0.79, EUR: 0.85, CAD: 0.57, AUD: 0.52 };

/** 1 inside 50-90% of budget, tapering outside; null means "drop it". Unknown currency stays neutral. */
function budgetFit(p: CatalogProduct, input: WrapInput): number | null {
  if (!input.budget || p.price == null) return 0.6;
  const from = TO_GBP[p.currency?.toUpperCase() ?? ""];
  const to = TO_GBP[input.currency];
  if (!from || !to) return 0.5;
  const r = (p.price * from) / to / input.budget;
  if (r > 1.15) return null;
  if (r > 0.9) return 0.8;
  if (r >= 0.5) return 1;
  return 0.4 + r;
}

function reason(profile: Profile, vibes: Profile): string {
  let best = "";
  let bestScore = 0;
  for (const k of Object.keys(vibes)) {
    const s = (profile[k] ?? 0) * vibes[k];
    if (s > bestScore) {
      bestScore = s;
      best = k;
    }
  }
  return best ? `For their ${VIBE_LABEL[best] ?? best} side` : "A crowd-pleaser while we dig deeper";
}

export function hasCatalog() {
  return catalog.products.length > 0;
}

export function instantPicks(input: WrapInput, opts: { dna?: GiftDNA; count?: number } = {}): CuratedProduct[] {
  const count = opts.count ?? 6;
  const base = profileFromInput(input);
  const profile = opts.dna ? profileFromDna(opts.dna, base) : base;

  const scored = catalog.products
    .map((p) => {
      const fit = budgetFit(p, input);
      if (fit == null) return null;
      const vibes = productVibes(p);
      return { p, vibes, score: 0.75 * cosine(profile, vibes) + 0.25 * fit };
    })
    .filter((x): x is NonNullable<typeof x> => x != null);

  // Greedy diverse pick: penalise repeating the same kind of object or shop.
  const picked: typeof scored = [];
  const kinds = new Map<string, number>();
  const kindOf = (p: CatalogProduct) => p.seedQuery.split(" ").pop() ?? p.seedQuery; // "lamp", "camera", "mug"…
  const shops = new Map<string, number>();
  while (picked.length < count && scored.length) {
    let bestIdx = 0;
    let bestAdj = -Infinity;
    scored.forEach((c, i) => {
      const adj = c.score - 0.3 * (kinds.get(kindOf(c.p)) ?? 0) - 0.15 * (shops.get(c.p.domain) ?? 0);
      if (adj > bestAdj) {
        bestAdj = adj;
        bestIdx = i;
      }
    });
    const [c] = scored.splice(bestIdx, 1);
    picked.push(c);
    kinds.set(kindOf(c.p), (kinds.get(kindOf(c.p)) ?? 0) + 1);
    shops.set(c.p.domain, (shops.get(c.p.domain) ?? 0) + 1);
  }

  return picked.map(({ p, vibes }) => ({
    id: `instant-${p.id}`,
    url: p.url,
    domain: p.domain,
    name: p.name.replace(/^[\s|·•–-]+/, "").trim(),
    brand: p.brand,
    description: p.description,
    price: p.price,
    currency: p.currency,
    availability: p.availability,
    images: p.images,
    queryId: "instant",
    query: p.seedQuery,
    angle: reason(profile, vibes),
    level: "familiar",
    verifiedAt: catalog.builtAt ?? new Date().toISOString(),
    connection: reason(profile, vibes),
    sectionId: "instant",
  }));
}
