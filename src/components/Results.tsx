"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import GiftGrid from "./GiftGrid";
import { PixelStars, PixelZig, RainbowRibbon } from "./Art";
import { detectInput, stream, themeFrom } from "@/lib/client";
import { currencyForLocale, currencySymbol, toCurrency } from "@/lib/money";
import { MAX_GIFTS, type Gift, type Reading, type Source, type StreamEvent } from "@/lib/types";

// Matches the server limit: the first round plus 3 more per playlist.
const MAX_ROUNDS = 4;
const BUDGETS = [0, 25, 50, 100];

type Phase = "loading" | "idle" | "exhausted" | "error";

export default function Results({ query, onSearch, onHome }: { query: string; onSearch: (q: string) => void; onHome: (error?: string) => void }) {
  const [source, setSource] = useState<Source | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const [gifts, setGifts] = useState<Gift[]>([]);
  const [status, setStatus] = useState("Opening the playlist");
  const [phase, setPhase] = useState<Phase>("loading");
  const [error, setError] = useState<string | null>(null);
  const [budget, setBudget] = useState(0);
  const [shownCount, setShownCount] = useState(0);
  const [currency] = useState(() => currencyForLocale(typeof navigator !== "undefined" ? navigator.language || "en-US" : "en-US"));

  // Everything the server needs to keep finding more, without storing anything itself.
  const ctx = useRef({ notes: null as string | null, usedQueries: [] as string[], seen: [] as string[], kinds: [] as string[], round: 0, empty: 0 });
  const abort = useRef<AbortController | null>(null);
  const ids = useRef(new Set<string>());
  const sourceRef = useRef<Source | null>(null);
  const readingRef = useRef<Reading | null>(null);
  const busy = useRef(false);
  const runId = useRef(0);
  const nearEnd = useRef(false);
  const moreRef = useRef<() => void>(() => {});

  const onEvent = useCallback(
    (e: StreamEvent) => {
      switch (e.type) {
        case "source":
          sourceRef.current = e.source;
          setSource(e.source);
          document.title = `Gifts for ${e.source.name} — Spotify Wrapped Wrapped`;
          break;
        case "reading":
          readingRef.current = e.reading;
          setReading(e.reading);
          break;
        case "notes":
          ctx.current.notes = e.notes;
          break;
        case "status":
          setStatus(e.text);
          break;
        case "gifts": {
          const room = MAX_GIFTS - ids.current.size;
          const fresh = e.gifts.filter((g) => !ids.current.has(g.id)).slice(0, Math.max(0, room));
          fresh.forEach((g) => ids.current.add(g.id));
          if (fresh.length) setGifts((gs) => [...gs, ...fresh]);
          break;
        }
        case "done":
          ctx.current.usedQueries.push(...e.usedQueries);
          ctx.current.seen = [...new Set([...ctx.current.seen, ...e.seen])].slice(-3000);
          ctx.current.kinds.push(...e.kinds);
          ctx.current.round++;
          ctx.current.empty = e.found ? 0 : ctx.current.empty + 1;
          break;
        case "error":
          setError(e.message);
          break;
      }
    },
    [],
  );

  const run = useCallback(
    async (body: unknown) => {
      if (busy.current) return;
      const id = ++runId.current;
      busy.current = true;
      setPhase("loading");
      setError(null);
      const ac = new AbortController();
      abort.current = ac;
      let failed = false;
      let message: string | undefined;
      try {
        await stream("/api/gifts", body, (e) => {
          if (e.type === "error") {
            failed = true;
            message = e.message;
          }
          onEvent(e);
        }, ac.signal);
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        failed = true;
        setError("The connection dropped. Try again.");
      } finally {
        if (runId.current === id) busy.current = false;
      }
      if (runId.current !== id) return; // superseded or unmounted
      if (!sourceRef.current && failed) {
        // The link itself didn't work: back to the start, with the reason.
        onHome(message ?? "Couldn't open that link. Try again.");
        return;
      }
      const c = ctx.current;
      const next: Phase = failed && !ids.current.size ? "error" : c.round >= MAX_ROUNDS || c.empty >= 2 || ids.current.size >= MAX_GIFTS ? "exhausted" : "idle";
      setPhase(next);
      // If the reader is already near the end, go straight into the next round.
      if (next === "idle" && nearEnd.current) setTimeout(() => moreRef.current(), 0);
    },
    [onEvent, onHome],
  );

  useEffect(() => {
    // Deferred a tick: a mount that is immediately undone (React dev mode) never starts a request.
    const t = setTimeout(() => run({ input: query }), 0);
    const a = abort;
    const r = runId;
    return () => {
      clearTimeout(t);
      a.current?.abort();
      r.current++;
      busy.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const more = useCallback(() => {
    if (busy.current || !sourceRef.current || !readingRef.current || phase === "exhausted") return;
    const c = ctx.current;
    run({ more: { source: sourceRef.current, reading: readingRef.current, notes: c.notes, usedQueries: c.usedQueries.slice(-300), seen: c.seen, kinds: c.kinds.slice(-900), shown: ids.current.size, round: Math.max(1, c.round) } });
  }, [run, phase]);

  // Infinite scroll: start the next round well before the reader reaches the end.
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    moreRef.current = more;
  }, [more]);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        nearEnd.current = entry.isIntersecting;
        if (entry.isIntersecting) more();
      },
      { rootMargin: "3500px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [more]);

  const visible = useCallback(
    (g: Gift) => {
      if (!budget) return true;
      if (g.price == null) return false;
      const p = toCurrency(g.price, g.currency, currency);
      return p != null && p <= budget;
    },
    [budget, currency],
  );

  const theme = useMemo(() => themeFrom(source?.color ?? null) as React.CSSProperties, [source?.color]);
  const loading = phase === "loading";
  const sym = currencySymbol(currency);

  const [first, last] = splitTitle(reading?.title ?? "");

  return (
    <main className="results grain" style={theme}>
      <header className="topbar">
        <button className="topbar-logo" onClick={() => onHome()} aria-label="Spotify Wrapped Wrapped: start over" />
        <TopSearch onSearch={onSearch} />
      </header>

      <section className="r-hero">
        <RainbowRibbon className="r-ribbon" />
        <PixelStars className="r-stars" />
        <div className="r-hero-inner">
          <a className="r-cover" href={source?.url ?? undefined} target="_blank" rel="noopener noreferrer" aria-label="Open on Spotify">
            <span className="r-cover-block" aria-hidden />
            {source?.cover ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={source.cover} alt="" />
            ) : (
              <span className={`r-cover-empty${source ? "" : " shimmer"}`}>{source ? "♪" : ""}</span>
            )}
          </a>
          <div className="r-meta">
            <p className="label label--green">✦ Unwrapping gifts for someone who loves</p>
            <p className="r-source">
              {source ? (
                <>
                  <span className="r-source-name">{source.name}</span>
                  <span className="r-source-by">
                    {source.byline && source.byline !== source.name ? `${source.byline} · ` : ""}
                    {source.kind === "text" ? "typed in" : source.trackCount > 1 ? `${source.trackCount} songs` : "1 song"}
                  </span>
                </>
              ) : (
                <span className="sk-line shimmer" style={{ width: 220, height: 20 }} />
              )}
            </p>
            {reading ? (
              <>
                <h1 className="r-title pop">
                  {first} <em>{last}</em>
                </h1>
                {reading.summary && <p className="r-summary pop" style={{ animationDelay: "120ms" }}>{reading.summary}</p>}
              </>
            ) : (
              <div className="r-title-skeleton" aria-hidden>
                <span className="sk-line shimmer" style={{ width: "72%", height: 56 }} />
                <span className="sk-line shimmer" style={{ width: "92%", height: 16 }} />
                <span className="sk-line shimmer" style={{ width: "58%", height: 16 }} />
              </div>
            )}
            {source && source.artists.length > 0 && (
              <ul className="r-artists">
                {source.artists.slice(0, 8).map((a) => (
                  <li key={a.name}>{a.name}</li>
                ))}
                {source.artists.length > 8 && <li className="r-artists-more">+{source.artists.length - 8} more</li>}
              </ul>
            )}
          </div>
        </div>
      </section>

      <div className="toolbar">
        <div className="toolbar-inner">
          <div className="toolbar-status" aria-live="polite">
            {loading ? <Equalizer /> : <span className="dot" />}
            <span>
              {shownCount > 0 && <b>{shownCount} gifts</b>}
              {shownCount > 0 && <span className="toolbar-sep"> · </span>}
              {loading ? status : phase === "exhausted" ? "that's everything we found" : "scroll for more"}
            </span>
          </div>
          <div className="budget" role="radiogroup" aria-label="Budget">
            {BUDGETS.map((b) => (
              <button key={b} role="radio" aria-checked={budget === b} className={budget === b ? "on" : ""} onClick={() => setBudget(b)}>
                {b ? (
                  <>
                    <span className="hide-sm">Under </span>
                    {sym}
                    {b}
                  </>
                ) : (
                  <>
                    Any<span className="hide-sm"> price</span>
                  </>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      <section className="feed">
        <GiftGrid gifts={gifts} visible={visible} loading={loading} onCount={setShownCount} />

        {!loading && shownCount === 0 && gifts.length > 0 && budget > 0 && (
          <div className="feed-note">
            Nothing under {sym}
            {budget} yet.{" "}
            <button className="pill-btn" onClick={() => setBudget(0)}>
              Show all prices
            </button>
          </div>
        )}
        {phase === "error" && (
          <div className="feed-note">
            {error ?? "Something went wrong."}{" "}
            <button className="pill-btn" onClick={() => (ids.current.size ? more() : run({ input: query }))}>
              Try again
            </button>
          </div>
        )}
        {phase === "idle" && (
          <div className="feed-note">
            <button className="pill-btn" onClick={more}>
              Unwrap more gifts &rarr;
            </button>
          </div>
        )}
        {phase === "exhausted" && (
          <div className="feed-note">
            That&rsquo;s the lot for this playlist.{" "}
            <button className="pill-btn" onClick={() => onHome()}>
              Try another one
            </button>
          </div>
        )}
        <div ref={sentinel} className="sentinel" />
      </section>

      <footer className="results-foot">
        <PixelZig className="foot-zig" />
        <p>Prices and stock were checked on each shop&rsquo;s own page just now, but can change. Links go straight to the shop; we earn no commission. Independent project, not affiliated with Spotify.</p>
      </footer>
    </main>
  );
}

/** "Velvet Static Reverie" -> ["Velvet Static", "Reverie"]: the last word gets the green. */
function splitTitle(t: string): [string, string] {
  const words = t.trim().split(/\s+/);
  if (words.length < 2) return ["", t];
  return [words.slice(0, -1).join(" "), words[words.length - 1]];
}

function TopSearch({ onSearch }: { onSearch: (q: string) => void }) {
  const [value, setValue] = useState("");
  const d = detectInput(value);
  const go = (raw: string) => {
    const k = detectInput(raw).kind;
    if (k === "spotify" || k === "text") onSearch(raw.trim());
  };
  return (
    <form
      className="topbar-search"
      onSubmit={(e) => {
        e.preventDefault();
        go(value);
      }}
    >
      <label className={`pill-field pill-field--small${d.kind === "badlink" ? " is-bad" : ""}`}>
        <span className="sr-only">Another Spotify link</span>
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onPaste={(e) => {
            const text = e.clipboardData.getData("text").trim();
            if (detectInput(text).kind === "spotify") {
              e.preventDefault();
              go(text);
            }
          }}
          placeholder="Paste another playlist"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
        />
        <button type="submit" className="pill-go" aria-label="Unwrap gifts">
          &rarr;
        </button>
      </label>
    </form>
  );
}

function Equalizer() {
  return (
    <span className="eq" aria-hidden>
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}
