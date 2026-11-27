import "server-only";
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import {
  BODY_FONTS,
  DISPLAY_FONTS,
  LAYOUTS,
  LEVELS,
  SHAPES,
  type DiscoveryQuery,
  type GiftDNA,
  type Level,
  type MusicalUniverse,
  type ShopSection,
  type VerifiedProduct,
  type WrapInput,
} from "./types";

/**
 * An OpenAI model with Structured Outputs (Responses API + zodTextFormat)
 * turns sourced research into Gift DNA, plans product searches, and curates
 * verified products. It never sees Spotify data, and it never invents
 * products: it can only reference products by the ids of pages Context.dev
 * verified.
 */

// GPT-6.2 Sol is OpenAI's suggested starting point for most API workflows.
const MODEL = process.env.OPENAI_MODEL || "gpt-6.2-sol";
type Effort = "low" | "medium" | "high";
const EFFORT = (["low", "medium", "high"].includes(process.env.OPENAI_REASONING_EFFORT ?? "")
  ? process.env.OPENAI_REASONING_EFFORT
  : "low") as Effort;

let openai: OpenAI | null = null;
function getClient() {
  if (!process.env.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY is not set. Add it to .env.local (see .env.example).");
  }
  openai ??= new OpenAI({ maxRetries: 2, timeout: 120_000 });
  return openai;
}

async function structured<S extends z.ZodType>(schema: S, name: string, system: string, user: string): Promise<z.infer<S>> {
  const response = await getClient().responses.parse({
    model: MODEL,
    reasoning: { effort: EFFORT },
    max_output_tokens: 16000,
    input: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    text: { format: zodTextFormat(schema, name) },
  });
  if (response.status === "incomplete") {
    throw new Error(`The model stopped early (${response.incomplete_details?.reason ?? "incomplete"}). Please retry.`);
  }
  const refused = response.output.some(
    (item) => item.type === "message" && item.content.some((c) => c.type === "refusal"),
  );
  if (refused) throw new Error("The model declined this request. Try different artists.");
  if (!response.output_parsed) throw new Error("The model returned an unreadable answer. Please retry.");
  return response.output_parsed as z.infer<S>;
}

const SYSTEM = `You are the creative director of "Spotify Wrapped Wrapped", an independent, unofficial gift-discovery experience (not affiliated with Spotify).
You translate musical taste into an aesthetic profile called Gift DNA, then into web searches that will surface real, purchasable physical products from independent shops and makers.
Rules you always follow:
- Everything you say about a person is an aesthetic interpretation of their music, never a factual claim about their personality, identity, beliefs, health or private life.
- Ground cultural claims in the supplied research. If research is thin, stay general rather than inventing facts.
- The point is unexpected connections between music and objects. Avoid the obvious: no artist merchandise, no records/CDs/cassettes, no headphones, speakers or turntables, no posters or prints of the artist, no concert tickets, no gift cards.`;

// ---------------------------------------------------------------- Gift DNA + queries

const QueryZ = z.object({
  query: z.string().describe("3-6 word product search: object plus one material or style, e.g. 'speckled stoneware pour over set'. No locations, no 'maker', no 'buy'"),
  angle: z.string().describe("Under 12 words: the musical association this query follows"),
  level: z.enum(LEVELS),
});

const DnaZ = z.object({
  aestheticName: z.string().describe("2-4 word evocative name for the aesthetic, e.g. 'Woodsmoke Romanticism'"),
  tagline: z.string().describe("One playful sentence, under 16 words, describing the aesthetic"),
  universeSummary: z.string().describe("Two sentences on the musical universe, grounded in the research"),
  genres: z.array(z.string()).describe("3-6 genres"),
  eras: z.array(z.string()).describe("1-4 eras or decades"),
  movements: z.array(z.string()).describe("2-5 cultural or musical movements"),
  touchstones: z.array(z.string()).describe("4-8 cultural touchstones: influences, places, imagery"),
  strands: z
    .array(
      z.object({
        label: z.string().describe("e.g. Materials, Textures, Eras, Places, Rituals, Objects, Light"),
        values: z.array(z.string()).describe("2-4 short values"),
        weight: z.number().describe("0-100 strength of this strand"),
      }),
    )
    .describe("5-6 Gift DNA strands"),
  colourWords: z.array(z.string()).describe("4-6 evocative colour names from the music's visual world"),
  theme: z.object({
    layout: z.enum(LAYOUTS),
    displayFont: z.enum(DISPLAY_FONTS),
    bodyFont: z.enum(BODY_FONTS),
    shape: z.enum(SHAPES),
    palette: z.object({
      bg: z.string().describe("#RRGGBB page background"),
      surface: z.string().describe("#RRGGBB card background, close to bg"),
      ink: z.string().describe("#RRGGBB text colour, at least 7:1 contrast against bg and surface"),
      accent: z.string().describe("#RRGGBB bold accent, at least 3:1 contrast against bg"),
      accent2: z.string().describe("#RRGGBB second accent"),
    }),
    shopName: z.string().describe("Name of their personalised gift shop, 1-4 words, no artist names, not containing 'Spotify'"),
    shopTagline: z.string().describe("Shop strapline under 12 words"),
    heroWord: z.string().describe("One huge word for the shop hero, e.g. 'HUSH' or 'VOLTAGE'"),
  }),
  queries: z.array(QueryZ),
});

const LAYOUT_GUIDE = `Layouts: editorial = magazine spreads, serif drama, asymmetric grid; brutalist = raw grid lines, mono type, hard edges; collage = scattered polaroids, tape, handmade zine; gallery = museum calm, whitespace, plinths; rave = dark, neon, glitch, marquee energy.
Display fonts: anton (tall condensed shout), fraunces (soft old-style serif), instrument (elegant thin serif), syne (wide art-school grotesk), unbounded (round futuristic), dmserif (high-contrast fashion serif), spacemono (typewriter tech), bricolage (quirky expressive grotesk).
Body fonts: inter (neutral), spacegrotesk (techy), spacemono (mono), fraunces (bookish serif).
Shapes: blobs, circles, stars, grid, waves, shards.`;

export function queryMix(creativity: number): Record<Level, number> {
  if (creativity < 25) return { familiar: 5, adjacent: 3, lateral: 0, unhinged: 0 };
  if (creativity < 50) return { familiar: 2, adjacent: 4, lateral: 2, unhinged: 0 };
  if (creativity < 75) return { familiar: 0, adjacent: 2, lateral: 4, unhinged: 2 };
  return { familiar: 0, adjacent: 0, lateral: 3, unhinged: 5 };
}

const LEVEL_GUIDE = `Creativity levels for queries:
- familiar: the natural gift-shop reading of the aesthetic (folk -> hand-thrown ceramics; jazz -> fountain pen). Still never music merch.
- adjacent: one step removed, through a material, era, ritual or texture tied to the music.
- lateral: through a cultural movement, place, influence or visual motif from the research.
- unhinged: a bold conceptual leap that is surprising but defensible (dub techno -> a concrete desk planter; dream pop -> a fog machine). Must still be a real, safe, giftable physical object.`;

function budgetLine(input: WrapInput) {
  return input.budget ? `Gift budget: about ${input.budget} ${input.currency} per item.` : "No fixed budget.";
}

/** The taste the user gave us. Artists are optional: songs or a description alone are enough. */
function tasteLine(input: WrapInput) {
  const lines: string[] = [];
  if (input.artists.length) lines.push(`Artists: ${input.artists.join(", ")}`);
  if (input.vibe) lines.push(`Their taste in their own words: ${input.vibe}`);
  if (!input.artists.length) lines.push("No artists were named; rely on the songs, the description and the research.");
  return lines.join("\n");
}

export async function interpretMusic(
  input: WrapInput,
  universe?: MusicalUniverse | null,
): Promise<{ dna: GiftDNA; queries: DiscoveryQuery[] }> {
  const mix = queryMix(input.creativity);
  const mixText = LEVELS.filter((l) => mix[l] > 0)
    .map((l) => `${mix[l]} ${l}`)
    .join(", ");

  const user = `${tasteLine(input)}
${input.tracks.length ? `Favourite songs: ${input.tracks.join("; ")}` : ""}
${budgetLine(input)}
Creativity setting: ${input.creativity}/100.

${
    universe && (universe.artists.length || universe.sharedThreads.length)
      ? `Sourced research from Context.dev (JSON):\n${JSON.stringify({ artists: universe.artists, sharedThreads: universe.sharedThreads })}`
      : "No sourced research is available yet: rely on well-established knowledge of these artists and stay general where unsure."
  }

Build their Gift DNA and a shop theme that looks dramatically specific to this music, not a generic template.
${LAYOUT_GUIDE}

Then write exactly ${mix.familiar + mix.adjacent + mix.lateral + mix.unhinged} product search queries: ${mixText}.
${LEVEL_GUIDE}
Query rules: 3-6 words naming a concrete physical product plus one material, colour or style (it is sent to a product-page search, so no places, no "UK", no "maker", no "buy"); never include artist or song names; make every query a different kind of object; ${input.budget ? `suit a budget around ${input.budget} ${input.currency}` : "any price range"}.`;

  const out = await structured(DnaZ, "gift_dna", SYSTEM, user);
  const queries: DiscoveryQuery[] = out.queries.slice(0, 10).map((q, i) => ({
    id: `q${i + 1}`,
    query: q.query.slice(0, 200),
    angle: q.angle,
    level: q.level,
  }));
  const { queries: _drop, ...rest } = out;
  void _drop;
  return { dna: sanitizeDna(rest as GiftDNA), queries };
}

// ---------------------------------------------------------------- extra queries (creativity slider)

const MoreQueriesZ = z.object({ queries: z.array(QueryZ) });

export async function planMoreQueries(
  input: WrapInput,
  dna: GiftDNA,
  level: Level,
  already: string[],
): Promise<DiscoveryQuery[]> {
  const user = `Gift DNA: ${JSON.stringify({
    aestheticName: dna.aestheticName,
    genres: dna.genres,
    eras: dna.eras,
    movements: dna.movements,
    touchstones: dna.touchstones,
    strands: dna.strands,
  })}
${tasteLine(input)}
${budgetLine(input)}

The user moved the creativity slider. Write 4 new product search queries, all at level "${level}".
${LEVEL_GUIDE}
Do not repeat these existing searches or their object types: ${already.join(" | ")}
Query rules: 3-6 words, a concrete physical product plus one material, colour or style; no places, no "maker", no "buy"; no artist or song names.`;

  const out = await structured(MoreQueriesZ, "more_queries", SYSTEM, user);
  const stamp = Date.now().toString(36).slice(-4);
  return out.queries.slice(0, 5).map((q, i) => ({
    id: `m${stamp}${i}`,
    query: q.query.slice(0, 200),
    angle: q.angle,
    level,
  }));
}

// ---------------------------------------------------------------- curation

const CurateZ = z.object({
  sections: z
    .array(z.object({ id: z.string(), title: z.string().describe("2-5 words"), blurb: z.string().describe("Under 18 words") }))
    .describe("2-4 shop sections named in the voice of the aesthetic"),
  picks: z.array(
    z.object({
      productId: z.string(),
      sectionId: z.string(),
      connection: z.string().describe("Under 30 words: the specific musical association that makes this a fitting gift, framed as interpretation"),
    }),
  ),
});

export async function curateShop(
  input: WrapInput,
  dna: GiftDNA,
  products: VerifiedProduct[],
  opts: { min: number; max: number; existingSections?: ShopSection[] },
): Promise<{ sections: ShopSection[]; picks: { productId: string; sectionId: string; connection: string }[] }> {
  const catalogue = products.map((p) => ({
    id: p.id,
    name: p.name,
    brand: p.brand,
    retailer: p.domain,
    price: p.price != null ? `${p.price} ${p.currency ?? ""}`.trim() : "not listed",
    description: (p.description ?? "").slice(0, 280),
    foundBy: p.angle,
    level: p.level,
  }));

  const user = `Recipient: ${input.recipientName || "someone special"}. ${budgetLine(input)}
Gift DNA: ${JSON.stringify({
    aestheticName: dna.aestheticName,
    tagline: dna.tagline,
    movements: dna.movements,
    touchstones: dna.touchstones,
    strands: dna.strands,
  })}
${tasteLine(input)}

Verified products (scraped from their real product pages by Context.dev):
${JSON.stringify(catalogue)}

Curate the shop. Pick between ${opts.min} and ${opts.max} products (fewer only if not enough are suitable).
- Only use productId values from the list above. Never invent products or details.
- Prefer variety: different object types, at most 2 per retailer.
- Skip anything that is music merchandise, not a giftable physical product, a bulk/wholesale lot, clearly irrelevant, or obviously far over budget.
- For each pick write a connection that names a specific musical association (an artist's imagery, era, place or movement). Do not claim facts about the product that are not in its data.
${opts.existingSections ? `Existing sections you may reuse by id: ${JSON.stringify(opts.existingSections)}. You may add one new section.` : ""}`;

  return structured(CurateZ, "curation", SYSTEM, user);
}

// ---------------------------------------------------------------- safety net for theme values

const HEX = /^#[0-9a-f]{6}$/i;

function hexToRgb(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function luminance(hex: string) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string) {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

function sanitizeDna(dna: GiftDNA): GiftDNA {
  const p = { ...dna.theme.palette };
  const fix = (v: string, fallback: string) => (HEX.test(v?.trim()) ? v.trim() : fallback);
  p.bg = fix(p.bg, "#141414");
  p.surface = fix(p.surface, p.bg);
  p.ink = fix(p.ink, "#f5f5f5");
  p.accent = fix(p.accent, "#ff4fd8");
  p.accent2 = fix(p.accent2, p.accent);
  const darkBg = luminance(p.bg) < 0.35;
  if (contrast(p.ink, p.bg) < 7 || contrast(p.ink, p.surface) < 4.5) p.ink = darkBg ? "#fafafa" : "#111111";
  if (contrast(p.surface, p.bg) > 2.2 && contrast(p.ink, p.surface) < 4.5) p.surface = p.bg;
  if (contrast(p.accent, p.bg) < 2) p.accent = darkBg ? "#ffd23f" : "#d7263d";

  return {
    ...dna,
    strands: dna.strands.slice(0, 6).map((s) => ({ ...s, weight: Math.max(10, Math.min(100, Math.round(s.weight))) })),
    theme: {
      ...dna.theme,
      palette: p,
      shopName: dna.theme.shopName.replace(/spotify/gi, "").trim() || dna.aestheticName,
      heroWord: dna.theme.heroWord.split(/\s+/)[0]?.slice(0, 14) || "GIFTS",
    },
  };
}
