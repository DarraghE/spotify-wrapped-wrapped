// Shared types between the server pipeline and the client experience.

export const LEVELS = ["familiar", "adjacent", "lateral", "unhinged"] as const;
export type Level = (typeof LEVELS)[number];

export const LAYOUTS = ["editorial", "brutalist", "collage", "gallery", "rave"] as const;
export type Layout = (typeof LAYOUTS)[number];

export const DISPLAY_FONTS = [
  "anton",
  "fraunces",
  "instrument",
  "syne",
  "unbounded",
  "dmserif",
  "spacemono",
  "bricolage",
] as const;
export type DisplayFont = (typeof DISPLAY_FONTS)[number];

export const BODY_FONTS = ["inter", "spacegrotesk", "spacemono", "fraunces"] as const;
export type BodyFont = (typeof BODY_FONTS)[number];

export const SHAPES = ["blobs", "circles", "stars", "grid", "waves", "shards"] as const;
export type Shape = (typeof SHAPES)[number];

export const CURRENCIES = ["GBP", "USD", "EUR", "CAD", "AUD"] as const;
export type Currency = (typeof CURRENCIES)[number];

export interface WrapInput {
  artists: string[];
  tracks: string[];
  /** Free-text description of their taste (genres, moods, eras). Lets people wrap without naming an artist. */
  vibe?: string;
  recipientName?: string;
  budget?: number;
  currency: Currency;
  creativity: number; // 0..100
}

/** What Context.dev research found about the music (sourced). */
export interface MusicalUniverse {
  artists: {
    name: string;
    genres: string[];
    era: string;
    influences: string[];
    movements: string[];
    visualAesthetic: string;
    imagery: string[];
    places: string[];
  }[];
  sharedThreads: string[];
  sources: string[];
  partial: boolean;
}

export interface Palette {
  bg: string;
  surface: string;
  ink: string;
  accent: string;
  accent2: string;
}

export interface ShopTheme {
  layout: Layout;
  displayFont: DisplayFont;
  bodyFont: BodyFont;
  shape: Shape;
  palette: Palette;
  shopName: string;
  shopTagline: string;
  heroWord: string;
}

export interface DnaStrand {
  label: string; // e.g. "Materials"
  values: string[];
  weight: number; // 0..100
}

export interface GiftDNA {
  aestheticName: string;
  tagline: string;
  universeSummary: string;
  genres: string[];
  eras: string[];
  movements: string[];
  touchstones: string[];
  strands: DnaStrand[];
  colourWords: string[];
  theme: ShopTheme;
}

export interface DiscoveryQuery {
  id: string;
  query: string;
  angle: string;
  level: Level;
}

export interface VerifiedProduct {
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
  queryId: string;
  query: string;
  angle: string;
  level: Level;
  verifiedAt: string;
}

export interface CuratedProduct extends VerifiedProduct {
  connection: string;
  sectionId: string;
}

export interface ShopSection {
  id: string;
  title: string;
  blurb: string;
}

export interface Shop {
  sections: ShopSection[];
  products: CuratedProduct[];
}

export interface CandidateSummary {
  url: string;
  title: string;
  domain: string;
}

export type StreamEvent =
  | { type: "status"; stage: Stage; message: string }
  | { type: "research"; universe: MusicalUniverse }
  | { type: "instant"; products: CuratedProduct[]; basis: "artists" | "dna" }
  | { type: "dna"; dna: GiftDNA }
  | { type: "queries"; queries: DiscoveryQuery[] }
  | {
      type: "search";
      queryId: string;
      query: string;
      resultCount: number;
      candidates: CandidateSummary[];
    }
  | { type: "checking"; url: string; domain: string; queryId: string }
  | { type: "verified"; product: VerifiedProduct }
  | { type: "rejected"; url: string; domain: string; reason: string }
  | { type: "shop"; shop: Shop }
  | { type: "more"; sections: ShopSection[]; products: CuratedProduct[]; level: Level }
  | { type: "error"; message: string }
  | { type: "done"; stats: RunStats };

export type Stage = "research" | "dna" | "discover" | "verify" | "curate";

export interface RunStats {
  contextCalls: number;
  credits: number;
  searches: number;
  pagesChecked: number;
  verified: number;
  ms: number;
}

export function levelFromCreativity(c: number): Level {
  const idx = Math.max(0, Math.min(3, Math.floor(c / 25)));
  return LEVELS[idx];
}

export function levelIndex(l: Level): number {
  return LEVELS.indexOf(l);
}
