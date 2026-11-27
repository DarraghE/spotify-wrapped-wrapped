"use client";
import { useCallback, useReducer, useRef, useState } from "react";
import Landing from "@/components/Landing";
import Reveal from "@/components/Reveal";
import Shop from "@/components/Shop";
import { streamEvents } from "@/lib/client-stream";
import { initialRun, mergeMore, reduceRun } from "@/lib/run-state";
import { levelFromCreativity, type CuratedProduct, type Level, type RunStats, type Shop as ShopT, type StreamEvent, type WrapInput } from "@/lib/types";

type Phase = "landing" | "reveal" | "shop";

const INSTANT_SECTION = { id: "instant", title: "Instant picks", blurb: "Pre-verified finds matched to their vibe in under a second." };

/** Appends the instant catalog picks to the curated shop as their own section. */
function withInstant(shop: ShopT, instant: CuratedProduct[]): ShopT {
  const urls = new Set(shop.products.map((p) => p.url));
  const extra = instant.filter((p) => !urls.has(p.url));
  if (!extra.length) return shop;
  return { sections: [...shop.sections, INSTANT_SECTION], products: [...shop.products, ...extra] };
}

type Action = { type: "reset" } | { type: "event"; e: StreamEvent };

function runReducer(state: typeof initialRun, a: Action) {
  return a.type === "reset" ? initialRun : reduceRun(state, a.e);
}

export default function Home() {
  const [phase, setPhase] = useState<Phase>("landing");
  const [input, setInput] = useState<WrapInput | null>(null);
  const [run, dispatch] = useReducer(runReducer, initialRun);
  const [shop, setShop] = useState<ShopT | null>(null);
  const [creativity, setCreativity] = useState(40);
  const [busy, setBusy] = useState(false);
  const [liveNote, setLiveNote] = useState<string | null>(null);
  const [moreStats, setMoreStats] = useState<RunStats | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const triedLevels = useRef(new Set<Level>());
  const extraQueries = useRef<string[]>([]);
  const instantRef = useRef<CuratedProduct[]>([]);

  const start = useCallback((inp: WrapInput) => {
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    dispatch({ type: "reset" });
    setShop(null);
    setInput(inp);
    setCreativity(inp.creativity);
    triedLevels.current = new Set([levelFromCreativity(inp.creativity)]);
    extraQueries.current = [];
    instantRef.current = [];
    setMoreStats(null);
    setLiveNote(null);
    setPhase("reveal");
    window.scrollTo({ top: 0 });
    streamEvents(
      "/api/wrap",
      inp,
      (e) => {
        dispatch({ type: "event", e });
        if (e.type === "instant") instantRef.current = e.products;
        if (e.type === "shop") setShop(withInstant(e.shop, instantRef.current));
      },
      ac.signal,
    ).catch((err) => {
      if ((err as Error).name !== "AbortError") dispatch({ type: "event", e: { type: "error", message: "Lost connection to the server." } });
    });
  }, []);

  const restart = () => {
    abortRef.current?.abort();
    setPhase("landing");
    window.scrollTo({ top: 0 });
  };

  const fetchMore = (value: number) => {
    if (!input || !shop || !run.dna || busy) return;
    const level = levelFromCreativity(value);
    const atLevel = shop.products.filter((p) => p.level === level).length;
    if (atLevel >= 3 || triedLevels.current.has(level)) return;
    triedLevels.current.add(level);
    setBusy(true);
    setLiveNote(`Context.dev is searching for ${level} gifts…`);
    const ac = new AbortController();
    abortRef.current = ac;
    let added = 0;
    streamEvents(
      "/api/more",
      {
        input: { ...input, creativity: value },
        level,
        dna: run.dna,
        existing: {
          urls: shop.products.map((p) => p.url),
          queries: [...run.queries.map((q) => q.query), ...extraQueries.current].slice(-60),
          sections: shop.sections,
        },
      },
      (e) => {
        if (e.type === "queries") {
          extraQueries.current.push(...e.queries.map((q) => q.query));
          setLiveNote(`Searching: ${e.queries.map((q) => `“${q.query}”`).join(", ")}`);
        } else if (e.type === "checking") setLiveNote(`Verifying a product page on ${e.domain}…`);
        else if (e.type === "verified") setLiveNote(`Verified ${e.product.name} at ${e.product.domain}`);
        else if (e.type === "more") {
          added = e.products.length;
          setShop((s) => (s ? mergeMore(s, e.sections, e.products) : s));
        } else if (e.type === "error") setLiveNote(e.message);
        else if (e.type === "done") {
          setMoreStats((prev) => ({
            contextCalls: (prev?.contextCalls ?? 0) + e.stats.contextCalls,
            credits: (prev?.credits ?? 0) + e.stats.credits,
            searches: (prev?.searches ?? 0) + e.stats.searches,
            pagesChecked: (prev?.pagesChecked ?? 0) + e.stats.pagesChecked,
            verified: (prev?.verified ?? 0) + e.stats.verified,
            ms: (prev?.ms ?? 0) + e.stats.ms,
          }));
          setLiveNote(added ? `Added ${added} new ${level} finds, verified live` : null);
        }
      },
      ac.signal,
    )
      .catch(() => setLiveNote("Search interrupted."))
      .finally(() => {
        setBusy(false);
        setTimeout(() => setLiveNote(null), 6000);
      });
  };

  const stats: RunStats | null = run.stats
    ? moreStats
      ? {
          contextCalls: run.stats.contextCalls + moreStats.contextCalls,
          credits: run.stats.credits + moreStats.credits,
          searches: run.stats.searches + moreStats.searches,
          pagesChecked: run.stats.pagesChecked + moreStats.pagesChecked,
          verified: run.stats.verified + moreStats.verified,
          ms: run.stats.ms + moreStats.ms,
        }
      : run.stats
    : null;

  if (phase === "reveal" && input) {
    return <Reveal run={run} input={input} onOpen={() => setPhase("shop")} onRestart={restart} />;
  }
  if (phase === "shop" && input && shop && run.dna) {
    return (
      <Shop
        shop={shop}
        dna={run.dna}
        input={input}
        creativity={creativity}
        onCreativity={setCreativity}
        onCommit={fetchMore}
        busy={busy}
        liveNote={liveNote}
        stats={stats}
        onRestart={restart}
      />
    );
  }
  return <Landing onWrap={start} initial={input} />;
}
