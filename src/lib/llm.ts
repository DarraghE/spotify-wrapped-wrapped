import "server-only";
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import type { Reading, Source, Thread } from "./types";

/**
 * The model does three small jobs:
 *  1. quickIdeas  (fast model)  -> a first handful of gift ideas, so searching starts in seconds
 *  2. readMusic   (main model)  -> the page headline + the main, more considered set of ideas
 *  3. judge       (fast model)  -> scores verified products and writes the one-line "why"
 * It never invents products: it only ever sees products we've already verified.
 */

/*
 * Cost guard. Only mid- and low-priced models are allowed, and reasoning never
 * goes above "low", whatever the environment says. Prices per 1M tokens (in/out):
 *   gpt-6.1-terra  $1.00 / $5.00   main: reads the music, writes ideas
 *   gpt-5.4-mini   $0.75 / $4.50   fast: quick ideas + judging (reasoning off)
 *   gpt-5.4-nano   $0.20 / $1.25   allowed as an override
 *   gpt-6-luna     $0.10 / $0.50   allowed as an override
 * Deliberately not allowed: gpt-6.2-sol ($2/$10), gpt-6.2-astra ($8/$40), *-pro models.
 */
type Effort = "none" | "low";
const ALLOWED_MODELS = new Set(["gpt-6.1-terra", "gpt-5.4-mini", "gpt-5.4-nano", "gpt-6-luna"]);
// Models that reject reasoning "none" get "low" instead.
const NO_NONE = new Set<string>();

function pick(envModel: string | undefined, fallback: string, envEffort: string | undefined, fallbackEffort: Effort) {
  const model = envModel && ALLOWED_MODELS.has(envModel) ? envModel : fallback;
  if (envModel && model !== envModel) console.warn(`[llm] ${envModel} isn't on the allowed (cheap) list; using ${fallback}.`);
  let effort: Effort = envEffort === "none" || envEffort === "low" ? envEffort : fallbackEffort;
  if (effort === "none" && NO_NONE.has(model)) effort = "low";
  return { model, effort };
}

const MAIN = pick(process.env.OPENAI_MODEL, "gpt-6.1-terra", process.env.OPENAI_REASONING_EFFORT, "low");
const FAST = pick(process.env.OPENAI_FAST_MODEL, "gpt-5.4-mini", process.env.OPENAI_FAST_REASONING_EFFORT, "none");

let openai: OpenAI | null = null;
function ai() {
  if (!process.env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY is not set (see .env.example).");
  openai ??= new OpenAI({ maxRetries: 2, timeout: 90_000 });
  return openai;
}

async function structured<S extends z.ZodType>(opts: { schema: S; name: string; user: string; fast?: boolean }): Promise<z.infer<S>> {
  const { model, effort } = opts.fast ? FAST : MAIN;
  const res = await ai().responses.parse({
    model,
    reasoning: { effort },
    // Hard ceiling per call (includes reasoning tokens); real calls use roughly 500-2,500.
    max_output_tokens: 6_000,
    input: [
      { role: "system", content: SYSTEM },
      { role: "user", content: opts.user },
    ],
    text: { format: zodTextFormat(opts.schema, opts.name) },
  });
  if (!res.output_parsed) throw new Error(res.status === "incomplete" ? "The model ran out of room. Try again." : "The model returned nothing usable.");
  return res.output_parsed as z.infer<S>;
}

const SYSTEM = `You are a brilliant, tasteful gift scout. Someone wants to buy a present for a person, and all they know is that person's music.
You read music like a stylist reads a moodboard: the eras, scenes, places, textures, colours, rituals and objects that live around it. Then you find physical gifts that person would genuinely love.
Principles:
- Specific beats generic. "A ribbed amber glass tumbler" beats "a nice glass". Every idea should feel like it could only come from THIS music.
- Never obvious music stuff: no band merch, records, record players, CDs, cassettes or cassette players, music boxes, artist posters, headphones, speakers, instruments, concert tickets or gift cards.
- Real, giftable objects, mostly 15-150 in any currency, the kind of thing independent shops sell.
- Talk about the music, never make claims about the person's identity, health, beliefs or private life.`;

// ------------------------------------------------------------------ ideas

const ThreadZ = z.object({
  query: z
    .string()
    .describe("3-6 word product search: a concrete object + a material, colour, pattern or style. e.g. 'ribbed amber glass tumbler', 'cherry wood incense holder'. No artist names, places, brands, 'gift', 'buy' or 'for him/her'."),
  why: z.string().describe("Max 12 words. The specific musical link, naming an artist, song, album look or scene."),
  anchor: z.string().describe("The single artist this idea comes from, exactly as written in the input, or '' for the playlist as a whole."),
});

const ReadingZ = z.object({
  title: z.string().describe("2-4 words naming the aesthetic of this music, evocative and fresh, e.g. 'Sunburnt Cassette Romance', 'Neon Rain Melancholy'. No artist names."),
  summary: z.string().describe("One sentence, 14-24 words: the world this music lives in, vivid and sensory, about the music not the person."),
  tags: z.array(z.string()).describe("4 short tags: scenes, eras or moods (1-3 words each)"),
  ideas: z.array(ThreadZ).describe("Exactly 20 gift ideas"),
});

/** Everything we read from the playlist, as the model sees it. `maxTracks` trims only for the fast first call. */
function describeSource(s: Source, maxTracks = 100) {
  if (s.kind === "text") return `Artists they love: ${s.artists.map((a) => a.name).join(", ")}`;
  const weighted = s.artists.map((a) => (a.count >= 2 ? `${a.name} (${Math.round(a.count)} tracks)` : a.name)).join(", ");
  const lines = [
    `Spotify ${s.kind}: "${s.name}"${s.byline ? ` by ${s.byline}` : ""}, ${s.trackCount} tracks.`,
    `Artists, most-played first: ${weighted}`,
  ];
  const tracks = s.tracks.slice(0, maxTracks);
  if (tracks.length) lines.push(`${tracks.length === s.tracks.length ? "Every song" : "Songs"} (title — artists):\n${tracks.join("\n")}`);
  return lines.join("\n");
}

const VARIETY = `Spread ideas across many worlds: home & lighting, kitchen & drink, clothing, accessories, jewellery, bags, stationery & desk, art & prints (never of the artists), books, scent & bath, games & puzzles, outdoors & travel, plants, wellbeing & rituals.
Every idea must be a different kind of object (never two lamps or two mugs). Mix price points: a third safe crowd-pleasers, a third clever, a third delightfully unexpected but defensible.
Anchor most ideas on specific artists, songs or album imagery from the list, spread across many different artists.`;

export async function quickIdeas(source: Source): Promise<Thread[]> {
  const out = await structured({
    schema: z.object({ ideas: z.array(ThreadZ).describe("Exactly 10 gift ideas") }),
    name: "quick_ideas",
    fast: true,
    user: `${describeSource(source, 40)}

Write 10 gift ideas as product searches: strong, clearly-fitting crowd-pleasers, each a different kind of object.
${VARIETY}`,
  });
  return cleanThreads(out.ideas, source);
}

export async function readMusic(source: Source, avoid: string[] = []): Promise<{ reading: Reading; threads: Thread[] }> {
  const out = await structured({
    schema: ReadingZ,
    name: "music_reading",
    user: `${describeSource(source)}

1. Name the aesthetic and describe its world.
2. Write 20 gift ideas as product searches.
${VARIETY}${avoid.length ? `\nThese are already covered, so don't repeat these objects: ${avoid.join(" | ")}` : ""}`,
  });
  return {
    reading: { title: out.title.trim(), summary: out.summary.trim(), tags: out.tags.slice(0, 4) },
    threads: cleanThreads(out.ideas, source),
  };
}

export async function moreIdeas(source: Source, reading: Reading, notes: string | null, used: string[], round: number): Promise<Thread[]> {
  const lean = [
    "Go one step further than the obvious: the materials, eras, places and rituals behind the music.",
    "Lean into imagery, places and scenes from the research notes, and into the less-played artists.",
    "Be playful and surprising: lateral leaps, niche hobbies, odd-but-perfect objects. Still giftable and defensible.",
    "Think about rituals: the morning, the commute, the night out, the slow Sunday that goes with this music.",
  ][(round - 1) % 4];
  const out = await structured({
    schema: z.object({ ideas: z.array(ThreadZ).describe("Exactly 24 new gift ideas") }),
    name: "more_ideas",
    user: `${describeSource(source)}
The aesthetic: "${reading.title}" — ${reading.summary}
${notes ? `\nResearch notes about the artists (from the web):\n${notes}\n` : ""}
They've already seen gifts from these searches. Do NOT repeat these objects or close variants:
${used.slice(-120).join(" | ")}

Write 24 fresh gift ideas as product searches. ${lean}
${VARIETY}`,
  });
  return cleanThreads(out.ideas, source);
}

const BANNED_IDEA = /\b(vinyl|record|records|turntable|cassette|cd|headphones?|speaker|music box|poster|guitar|piano|ukulele|drum|ticket|gift card|merch)\b/i;

function cleanThreads(ideas: z.infer<typeof ThreadZ>[], source: Source): Thread[] {
  const names = source.artists.map((a) => a.name.toLowerCase()).filter((n) => n.length > 3);
  const seen = new Set<string>();
  return ideas
    .map((t) => ({ query: t.query.replace(/["“”]/g, "").replace(/\s+/g, " ").trim().slice(0, 80), why: t.why.trim(), anchor: t.anchor.trim() }))
    .filter((t) => {
      const q = t.query.toLowerCase();
      if (q.split(" ").length < 2 || seen.has(q) || BANNED_IDEA.test(q)) return false;
      if (names.some((n) => q.includes(n))) return false;
      seen.add(q);
      return true;
    });
}

// ------------------------------------------------------------------ judging search results

export interface Candidate {
  id: string;
  title: string;
  store: string;
  description: string;
  idea: string;
  ideaWhy: string;
}

const JudgeZ = z.object({
  verdicts: z.array(
    z.object({
      id: z.string(),
      category: z.string().describe("What the object is, 1-2 lowercase words, singular, e.g. 'flask', 'incense holder', 'sunglasses', 'table lamp'"),
      score: z.number().describe("0-10"),
      why: z.string().describe("Shown to shoppers under the product. Max 14 words. A confident, specific reason it suits someone who loves this music: name an artist, song or scene."),
    }),
  ),
});

export interface Verdict {
  score: number;
  why: string;
  category: string;
}

export async function judge(source: Source, reading: Reading | null, items: Candidate[]): Promise<Map<string, Verdict>> {
  const out = await structured({
    schema: JudgeZ,
    name: "judge_gifts",
    fast: true,
    user: `Music: "${source.name}" — ${source.artists.slice(0, 12).map((a) => a.name).join(", ")}.${reading ? `\nAesthetic: "${reading.title}" — ${reading.summary}` : ""}

These product pages came up when searching for the gift idea shown with each one (title and snippet from the search result; price and stock get checked afterwards). Score each one 0-10 by asking: would a thoughtful friend who knows this music be happy to give this as a present?
- 9-10: a gift you'd be proud to give: beautiful, specific, clearly tied to the music.
- 7-8: a good, giftable fit for the idea and the music.
- 5-6: fine but generic, or only loosely connected.
- 0-4 (be strict): doesn't match its idea; a component, accessory or spare part for something else (keyboard parts, replacement lenses, refills, filters, mounts, hardware); a sample, bulk/wholesale lot, digital download, printable, pattern, custom-order placeholder or subscription; music merch or anything from the "never" list; a kids', baby, pet, wedding or party-supply item when the idea isn't; souvenirs and novelty tat; clothing basics with nothing special about them; anything that looks cheap, tacky, generic or not like a gift.

Rules for "why" (it's shown to shoppers): positive and specific, no hedging, never mention doubts, mismatches, what is unconfirmed, the score, or "this product". Don't start with "Perfect for". Say something about the object itself (material, colour, shape, use) and tie it to a specific artist or song; avoid stock phrases and don't reuse words from the aesthetic's name. Reference the music, e.g. "Hand-dipped and smoky, like a candle on a Bon Iver cabin windowsill."

${JSON.stringify(items)}

Return a verdict for every id.`,
  });
  return new Map(out.verdicts.map((v) => [v.id, { score: v.score, why: v.why.trim(), category: v.category.trim().toLowerCase() }]));
}
