import type {
  CandidateSummary,
  CuratedProduct,
  DiscoveryQuery,
  GiftDNA,
  MusicalUniverse,
  RunStats,
  Shop,
  Stage,
  StreamEvent,
  VerifiedProduct,
} from "./types";

export interface PageCheck {
  url: string;
  domain: string;
  state: "checking" | "verified" | "rejected";
  reason?: string;
  product?: VerifiedProduct;
  at: number;
}

export interface RunState {
  stage: Stage;
  message: string;
  log: string[];
  universe?: MusicalUniverse;
  dna?: GiftDNA;
  /** Pre-verified catalog picks shown before the live pipeline finishes. */
  instant?: CuratedProduct[];
  queries: DiscoveryQuery[];
  searches: Record<string, { resultCount: number; candidates: CandidateSummary[] }>;
  pages: PageCheck[];
  shop?: Shop;
  error?: string;
  stats?: RunStats;
  done: boolean;
}

export const initialRun: RunState = {
  stage: "research",
  message: "Starting",
  log: [],
  queries: [],
  searches: {},
  pages: [],
  done: false,
};

export function reduceRun(s: RunState, e: StreamEvent): RunState {
  switch (e.type) {
    case "status":
      return { ...s, stage: e.stage, message: e.message, log: [...s.log, e.message] };
    case "research":
      return {
        ...s,
        universe: e.universe,
        log: [...s.log, `Read ${e.universe.sources.length} sources about ${e.universe.artists.length} artists`],
      };
    case "instant":
      return { ...s, instant: e.products };
    case "dna":
      return { ...s, dna: e.dna, log: [...s.log, `Gift DNA: ${e.dna.aestheticName}`] };
    case "queries":
      return { ...s, queries: [...s.queries, ...e.queries] };
    case "search":
      return {
        ...s,
        searches: { ...s.searches, [e.queryId]: { resultCount: e.resultCount, candidates: e.candidates } },
      };
    case "checking":
      return {
        ...s,
        stage: "verify",
        pages: [...s.pages, { url: e.url, domain: e.domain, state: "checking", at: Date.now() }],
      };
    case "verified":
      return {
        ...s,
        pages: s.pages.map((p) =>
          p.url === e.product.url ? { ...p, state: "verified", product: e.product, at: Date.now() } : p,
        ),
      };
    case "rejected":
      return {
        ...s,
        pages: s.pages.map((p) => (p.url === e.url ? { ...p, state: "rejected", reason: e.reason, at: Date.now() } : p)),
      };
    case "shop":
      return { ...s, shop: e.shop };
    case "more":
      return s;
    case "error":
      return { ...s, error: e.message, done: true };
    case "done":
      return { ...s, stats: e.stats, done: true };
  }
}

export function mergeMore(shop: Shop, sections: Shop["sections"], products: CuratedProduct[]): Shop {
  const urls = new Set(shop.products.map((p) => p.url));
  return {
    sections,
    products: [...shop.products, ...products.filter((p) => !urls.has(p.url))],
  };
}
