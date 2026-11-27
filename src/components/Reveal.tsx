"use client";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import Shapes from "./Shapes";
import { tasteLabels } from "@/lib/input";
import type { RunState } from "@/lib/run-state";
import { formatPrice, onColor, UPPERCASE_DISPLAY } from "@/lib/theme";
import type { CuratedProduct, VerifiedProduct, WrapInput } from "@/lib/types";

type SlideId = "intro" | "universe" | "aesthetic" | "dna" | "discover" | "box";
const SLIDES: SlideId[] = ["intro", "universe", "aesthetic", "dna", "discover", "box"];
const MIN_MS: Record<SlideId, number> = { intro: 3500, universe: 7500, aesthetic: 6000, dna: 7500, discover: 7000, box: 0 };

const APP_COLORS = ["#ff3d8b", "#7b5cff", "#ff8a00", "#3de0ff"];

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export default function Reveal({
  run,
  input,
  onOpen,
  onRestart,
}: {
  run: RunState;
  input: WrapInput;
  onOpen: () => void;
  onRestart: () => void;
}) {
  const [idx, setIdx] = useState(0);
  const [slideAt, setSlideAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [opening, setOpening] = useState(false);

  const available = useMemo(
    () =>
      ({
        intro: true,
        // Research runs in parallel now; fall back to the Gift DNA if it is slower.
        universe: Boolean(run.universe || run.dna),
        aesthetic: Boolean(run.dna),
        dna: Boolean(run.dna),
        discover: run.queries.length > 0,
        box: Boolean(run.shop),
      }) satisfies Record<SlideId, boolean>,
    [run.universe, run.dna, run.queries.length, run.shop],
  );

  const uni = useMemo(
    () =>
      run.universe
        ? {
            names: run.universe.artists.map((a) => a.name),
            genres: unique(run.universe.artists.flatMap((a) => a.genres)),
            movements: unique(run.universe.artists.flatMap((a) => a.movements)),
            places: unique(run.universe.artists.flatMap((a) => a.places)),
            thread: run.universe.sharedThreads.slice(0, 2).join(". "),
            sources: run.universe.sources,
          }
        : run.dna
          ? {
              names: input.artists,
              genres: run.dna.genres,
              movements: run.dna.movements,
              places: run.dna.touchstones,
              thread: run.dna.universeSummary,
              sources: [] as string[],
            }
          : null,
    [run.universe, run.dna, input.artists],
  );

  const slide = SLIDES[idx];
  const elapsed = now - slideAt;
  const next = SLIDES[idx + 1];
  const canNext = Boolean(next && available[next]);

  // Auto-advance like a story once the next slide's real data has arrived.
  const live = useRef({ idx, slideAt, available });
  useEffect(() => {
    live.current = { idx, slideAt, available };
  }, [idx, slideAt, available]);
  useEffect(() => {
    const t = setInterval(() => {
      const ts = Date.now();
      setNow(ts);
      const { idx: i, slideAt: at, available: av } = live.current;
      const nxt = SLIDES[i + 1];
      if (nxt && av[nxt] && ts - at >= MIN_MS[SLIDES[i]]) {
        live.current = { ...live.current, idx: i + 1, slideAt: ts };
        setIdx(i + 1);
        setSlideAt(ts);
      }
    }, 250);
    return () => clearInterval(t);
  }, []);

  const go = (dir: 1 | -1) => {
    if (dir === 1 && !canNext) return;
    if (dir === -1 && idx === 0) return;
    setIdx((i) => i + dir);
    setSlideAt(Date.now());
  };

  const dna = run.dna;
  const pal = dna?.theme.palette;
  const themed = Boolean(pal) && idx >= 2;
  const bg = themed ? pal!.bg : "#0d0a12";
  const ink = themed ? pal!.ink : "#fbf7ff";
  const accent = themed ? pal!.accent : "#c8ff3d";
  const shapeColors = themed ? [pal!.accent, pal!.accent2, pal!.surface] : APP_COLORS;
  const displayFont = themed && dna ? `var(--f-${dna.theme.displayFont})` : "var(--f-anton)";
  const upper = !themed || !dna || UPPERCASE_DISPLAY.has(dna.theme.displayFont);
  const who = input.recipientName || "them";
  const whose = input.recipientName ? `${input.recipientName}’s` : "Their";

  const verified = run.pages.filter((p) => p.state === "verified");
  const checking = run.pages.filter((p) => p.state === "checking");

  return (
    <motion.main
      className="grain fixed inset-0 overflow-hidden"
      animate={{ backgroundColor: bg, color: ink }}
      transition={{ duration: 1.2 }}
      style={{ backgroundColor: bg, color: ink }}
    >
      <Shapes key={themed ? dna!.theme.shape : "intro"} shape={themed ? dna!.theme.shape : "blobs"} colors={shapeColors} opacity={0.35} />

      {/* Story progress */}
      <div className="absolute inset-x-0 top-0 z-30 flex gap-1.5 px-4 pt-4">
        {SLIDES.map((s, i) => {
          const fill = i < idx ? 1 : i > idx ? 0 : MIN_MS[s] ? Math.min(1, elapsed / MIN_MS[s]) : 1;
          const waiting = i === idx && fill >= 1 && !canNext && s !== "box";
          return (
            <div key={s} className="h-1.5 flex-1 overflow-hidden rounded-full" style={{ background: `${ink}33` }}>
              <div
                className={`h-full rounded-full ${waiting ? "animate-pulse" : ""}`}
                style={{ width: `${fill * 100}%`, background: ink, transition: "width 250ms linear" }}
              />
            </div>
          );
        })}
      </div>
      <div className="absolute inset-x-0 top-7 z-30 flex items-center justify-between px-4 font-mono text-[11px] uppercase tracking-[0.2em]">
        <span>Spotify Wrapped Wrapped · unofficial</span>
        <button type="button" onClick={onRestart} className="rounded-full px-3 py-1 hover:underline" style={{ border: `1px solid ${ink}55` }}>
          Start over
        </button>
      </div>

      {/* Tap zones */}
      <button type="button" aria-label="Previous" className="absolute inset-y-0 left-0 z-20 w-1/4 cursor-w-resize" onClick={() => go(-1)} />
      <button
        type="button"
        aria-label="Next"
        className={`absolute inset-y-0 right-0 z-20 w-1/4 ${canNext ? "cursor-e-resize" : "cursor-wait"}`}
        onClick={() => go(1)}
      />

      <div className="relative z-10 flex h-full items-center justify-center px-6 pb-24 pt-20 sm:px-12">
        <AnimatePresence mode="wait">
          {slide === "intro" && (
            <motion.section key="intro" className="w-full max-w-6xl" exit={{ opacity: 0, scale: 1.1 }}>
              <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="font-mono text-sm uppercase tracking-[0.3em]">
                Unwrapping {input.recipientName ? `${input.recipientName}’s` : "their"} Wrapped
              </motion.div>
              <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2">
                {tasteLabels(input).map((a, i) => (
                  <motion.span
                    key={a}
                    initial={{ y: 80, opacity: 0, rotate: i % 2 ? 6 : -6 }}
                    animate={{ y: 0, opacity: 1, rotate: 0 }}
                    transition={{ delay: 0.2 + i * 0.15, type: "spring", stiffness: 110 }}
                    className="font-display text-6xl uppercase leading-[0.9] sm:text-8xl"
                    style={{ color: APP_COLORS[i % APP_COLORS.length] }}
                  >
                    {a}
                  </motion.span>
                ))}
              </div>
              <StatusTicker run={run} ink={ink} />
            </motion.section>
          )}

          {slide === "universe" && uni && (
            <motion.section key="universe" className="w-full max-w-6xl" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, x: -80 }}>
              <SlideKicker>Their musical universe</SlideKicker>
              <div className="mt-6 grid items-center gap-10 lg:grid-cols-[1fr_1.1fr]">
                <Orbit names={uni.names.slice(0, 7)} ink={ink} colors={APP_COLORS} />
                <div>
                  <ChipCloud label="Genres" items={uni.genres.slice(0, 8)} delay={0.3} />
                  <ChipCloud label="Movements" items={uni.movements.slice(0, 6)} delay={0.8} />
                  <ChipCloud label={run.universe ? "Places" : "Touchstones"} items={uni.places.slice(0, 6)} delay={1.3} />
                  {uni.thread && (
                    <motion.p
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 1.9 }}
                      className="mt-6 text-2xl font-bold leading-snug sm:text-3xl"
                    >
                      “{uni.thread}”
                    </motion.p>
                  )}
                  {uni.sources.length > 0 && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 0.75 }} transition={{ delay: 2.4 }} className="mt-5 font-mono text-[11px] uppercase tracking-widest">
                      Researched live by Context.dev · {uni.sources.length} sources
                      <div className="mt-1 normal-case tracking-normal opacity-80">
                        {unique(uni.sources.map(hostOf)).slice(0, 6).join(" · ")}
                      </div>
                    </motion.div>
                  )}
                </div>
              </div>
            </motion.section>
          )}

          {slide === "aesthetic" && dna && (
            <motion.section key="aesthetic" className="w-full max-w-6xl text-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, y: -60 }}>
              <SlideKicker center>{whose} aesthetic is</SlideKicker>
              <h2 className={`mt-6 leading-[0.85] ${upper ? "uppercase" : ""}`} style={{ fontFamily: displayFont }}>
                {dna.aestheticName.split(" ").map((w, i) => (
                  <motion.span
                    key={i}
                    initial={{ y: 100, opacity: 0, rotate: i % 2 ? 5 : -5 }}
                    animate={{ y: 0, opacity: 1, rotate: 0 }}
                    transition={{ delay: 0.3 + i * 0.28, type: "spring", stiffness: 90 }}
                    className="mx-3 inline-block text-[15vw] sm:text-[10vw] lg:text-[9rem]"
                    style={{ color: i % 2 ? pal!.accent : ink }}
                  >
                    {w}
                  </motion.span>
                ))}
              </h2>
              <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.4 }} className="mx-auto mt-6 max-w-2xl text-xl sm:text-2xl">
                {dna.tagline}
              </motion.p>
              <div className="mt-10 flex flex-wrap justify-center gap-3">
                {[pal!.bg, pal!.surface, pal!.accent, pal!.accent2, pal!.ink].map((c, i) => (
                  <motion.div
                    key={i}
                    initial={{ scale: 0, rotate: -30 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{ delay: 1.8 + i * 0.12, type: "spring" }}
                    className="flex h-24 w-24 items-end rounded-full p-3 text-[10px] font-bold uppercase sm:h-28 sm:w-28"
                    style={{ background: c, color: onColor(c), border: `2px solid ${ink}33` }}
                  >
                    <span className="mx-auto text-center leading-tight">{dna.colourWords[i] ?? c}</span>
                  </motion.div>
                ))}
              </div>
            </motion.section>
          )}

          {slide === "dna" && dna && (
            <motion.section key="dna" className="w-full max-w-5xl" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, x: -80 }}>
              <SlideKicker>{whose} Gift DNA</SlideKicker>
              <div className="mt-8 space-y-5">
                {dna.strands.map((s, i) => (
                  <motion.div key={s.label} initial={{ opacity: 0, x: -40 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2 + i * 0.22 }}>
                    <div className="flex items-baseline justify-between gap-4">
                      <span className={`text-3xl sm:text-5xl ${upper ? "uppercase" : ""}`} style={{ fontFamily: displayFont }}>
                        <span className="mr-3 font-mono text-base opacity-60">#{i + 1}</span>
                        {s.label}
                      </span>
                      <span className="text-right text-sm sm:text-lg">{s.values.join(" · ")}</span>
                    </div>
                    <div className="mt-2 h-4 overflow-hidden rounded-full" style={{ background: `${ink}22` }}>
                      <motion.div
                        className="h-full rounded-full"
                        initial={{ width: 0 }}
                        animate={{ width: `${s.weight}%` }}
                        transition={{ delay: 0.4 + i * 0.22, duration: 1.1, ease: "easeOut" }}
                        style={{ background: i % 2 ? pal!.accent2 : pal!.accent }}
                      />
                    </div>
                  </motion.div>
                ))}
              </div>
              <motion.p initial={{ opacity: 0 }} animate={{ opacity: 0.7 }} transition={{ delay: 2.2 }} className="mt-8 text-sm">
                An aesthetic reading of the music, not a personality test.
              </motion.p>
            </motion.section>
          )}

          {slide === "discover" && (
            <motion.section key="discover" className="w-full max-w-6xl" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: 0.9 }}>
              <div className="flex flex-wrap items-end justify-between gap-4">
                <SlideKicker>Finding gifts across the internet</SlideKicker>
                <div className="text-right font-mono text-xs uppercase tracking-widest">
                  <span className="text-4xl font-bold" style={{ color: accent }}>
                    {verified.length}
                  </span>{" "}
                  verified · {run.pages.length} pages checked
                </div>
              </div>
              <div className="mt-6 grid gap-6 lg:grid-cols-[0.9fr_1.4fr]">
                <ul className="space-y-2">
                  {run.queries.map((q, i) => {
                    const s = run.searches[q.id];
                    return (
                      <motion.li
                        key={q.id}
                        initial={{ opacity: 0, x: -20 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: i * 0.06 }}
                        className="flex items-start gap-3 rounded-xl px-3 py-2 text-sm"
                        style={{ background: `${ink}12` }}
                      >
                        <span className="mt-0.5 font-mono text-[10px] uppercase opacity-70">{q.level}</span>
                        <span className="flex-1">
                          <span className="font-bold">“{q.query}”</span>
                          <span className="block text-xs opacity-70">{q.angle}</span>
                        </span>
                        <span className="font-mono text-xs">{s ? `${s.resultCount} results` : <span className="animate-pulse">searching…</span>}</span>
                      </motion.li>
                    );
                  })}
                </ul>
                <div className="grid max-h-[60vh] grid-cols-2 content-start gap-3 overflow-hidden sm:grid-cols-3">
                  <AnimatePresence>
                    {[...run.pages].reverse().slice(0, 12).map((p) => (
                      <motion.div
                        key={p.url}
                        layout
                        initial={{ opacity: 0, scale: 0.8, rotate: -4 }}
                        animate={{ opacity: p.state === "rejected" ? 0.45 : 1, scale: 1, rotate: 0 }}
                        exit={{ opacity: 0 }}
                        className="overflow-hidden rounded-2xl"
                        style={{ background: p.state === "verified" ? pal?.surface ?? "#222" : `${ink}10`, border: `2px solid ${p.state === "verified" ? accent : "transparent"}` }}
                      >
                        {p.state === "verified" && p.product ? (
                          <>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={p.product.images[0]} alt="" referrerPolicy="no-referrer" className="aspect-square w-full object-cover" />
                            <div className="p-2 text-xs">
                              <div className="line-clamp-1 font-bold">{p.product.name}</div>
                              <div className="opacity-70">
                                {p.domain}
                                {formatPrice(p.product.price, p.product.currency) ? ` · ${formatPrice(p.product.price, p.product.currency)}` : ""}
                              </div>
                            </div>
                          </>
                        ) : (
                          <div className="flex aspect-[4/3] flex-col justify-between p-3 text-xs">
                            <span className="font-mono">{p.state === "checking" ? "Verifying page…" : "✕ Skipped"}</span>
                            <span>
                              <span className="block font-bold">{p.domain}</span>
                              {p.reason && <span className="line-clamp-2 opacity-80">{p.reason}</span>}
                              {p.state === "checking" && <span className="mt-1 block h-1 w-full animate-pulse rounded" style={{ background: accent }} />}
                            </span>
                          </div>
                        )}
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
              </div>
              <div className="mt-4 font-mono text-[11px] uppercase tracking-widest opacity-70">
                {run.stage === "curate" ? "Wrapping it all up…" : checking.length ? `Context.dev is reading ${checking.length} product pages` : run.message}
              </div>
            </motion.section>
          )}

          {slide === "box" && dna && (
            <motion.section key="box" className="flex w-full max-w-3xl flex-col items-center text-center" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }}>
              <SlideKicker center>{input.recipientName ? `${input.recipientName}’s shop is wrapped` : "Their shop is wrapped"}</SlideKicker>
              <button
                type="button"
                onClick={() => {
                  if (opening) return;
                  setOpening(true);
                  setTimeout(onOpen, 900);
                }}
                className="relative z-30 mt-10 h-64 w-64 sm:h-80 sm:w-80"
                aria-label="Open the gift shop"
              >
                <motion.div
                  className="absolute inset-x-0 bottom-0 h-[78%] rounded-xl shadow-2xl"
                  style={{ background: pal!.accent }}
                  animate={opening ? { scale: [1, 1.05, 0.2], opacity: [1, 1, 0] } : { rotate: [0, -2, 2, 0] }}
                  transition={opening ? { duration: 0.9 } : { repeat: Infinity, duration: 2.4 }}
                >
                  <div className="ribbon-x absolute inset-0 rounded-xl" style={{ ["--ribbon" as string]: pal!.accent2 }} />
                </motion.div>
                <motion.div
                  className="absolute inset-x-[-6%] top-[14%] h-[18%] rounded-lg shadow-xl"
                  style={{ background: pal!.accent }}
                  animate={opening ? { y: -420, rotate: -35, opacity: 0 } : { y: [0, -8, 0] }}
                  transition={opening ? { duration: 0.8, ease: "easeIn" } : { repeat: Infinity, duration: 2.4 }}
                >
                  <div className="absolute inset-y-0 left-1/2 w-7 -translate-x-1/2" style={{ background: pal!.accent2 }} />
                  <div className="absolute -top-14 left-1/2 -translate-x-1/2 text-6xl">🎀</div>
                </motion.div>
              </button>
              <p className="mt-10 font-display text-4xl uppercase">{opening ? "Here we go…" : `Tap to open ${who === "them" ? "it" : "it, " + who}`}</p>
              {run.stats && (
                <p className="mt-4 font-mono text-[11px] uppercase tracking-widest opacity-75">
                  {run.shop?.products.length} gifts · {run.stats.searches} live searches · {run.stats.pagesChecked} pages verified by Context.dev
                </p>
              )}
            </motion.section>
          )}
        </AnimatePresence>
      </div>

      {slide !== "box" && <InstantTray run={run} ink={ink} />}

      {run.error && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/70 p-6">
          <div className="max-w-lg rounded-3xl bg-white p-8 text-black">
            <div className="font-display text-4xl uppercase">The ribbon snapped</div>
            <p className="mt-3">{run.error}</p>
            <button type="button" onClick={onRestart} className="mt-6 rounded-full bg-black px-6 py-3 font-bold text-white">
              Back to the start
            </button>
          </div>
        </div>
      )}
    </motion.main>
  );
}

function unique(xs: string[]) {
  const seen = new Set<string>();
  return xs.filter((x) => {
    const k = x.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function SlideKicker({ children, center = false }: { children: React.ReactNode; center?: boolean }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      className={`font-mono text-sm font-bold uppercase tracking-[0.3em] ${center ? "text-center" : ""}`}
    >
      {children}
    </motion.div>
  );
}

function ChipCloud({ label, items, delay }: { label: string; items: string[]; delay: number }) {
  if (!items.length) return null;
  return (
    <div className="mb-4">
      <div className="mb-2 font-mono text-[10px] uppercase tracking-widest opacity-60">{label}</div>
      <div className="flex flex-wrap gap-2">
        {items.map((it, i) => (
          <motion.span
            key={it}
            initial={{ opacity: 0, scale: 0.5 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: delay + i * 0.07, type: "spring" }}
            className="rounded-full border-2 px-3 py-1 text-sm font-semibold"
            style={{ borderColor: "currentColor" }}
          >
            {it}
          </motion.span>
        ))}
      </div>
    </div>
  );
}

function Orbit({ names, ink, colors }: { names: string[]; ink: string; colors: string[] }) {
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[420px]">
      <motion.div
        className="absolute inset-[30%] rounded-full"
        style={{ background: `radial-gradient(circle at 30% 30%, ${colors[0]}, ${colors[1]})` }}
        animate={{ scale: [1, 1.06, 1] }}
        transition={{ repeat: Infinity, duration: 3 }}
      />
      {[0.02, 0.16].map((inset, i) => (
        <div key={i} className="absolute rounded-full border-2 border-dashed" style={{ inset: `${inset * 100}%`, borderColor: `${ink}40` }} />
      ))}
      <motion.div className="absolute inset-0" animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 40, ease: "linear" }}>
        {names.map((n, i) => {
          const angle = (i / names.length) * Math.PI * 2;
          const r = i % 2 ? 34 : 46;
          return (
            <motion.div
              key={n}
              className="absolute -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${50 + Math.cos(angle) * r}%`, top: `${50 + Math.sin(angle) * r}%` }}
              initial={{ scale: 0 }}
              animate={{ scale: 1, rotate: -360 }}
              transition={{ scale: { delay: 0.2 + i * 0.12 }, rotate: { repeat: Infinity, duration: 40, ease: "linear" } }}
            >
              <span className="whitespace-nowrap rounded-full px-3 py-1 text-sm font-bold text-black" style={{ background: colors[i % colors.length] }}>
                {n}
              </span>
            </motion.div>
          );
        })}
      </motion.div>
    </div>
  );
}

function StatusTicker({ run, ink }: { run: RunState; ink: string }) {
  const [t0] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="mt-12 max-w-xl rounded-2xl p-4 font-mono text-xs" style={{ background: `${ink}14` }}>
      <div className="flex justify-between uppercase tracking-widest opacity-70">
        <span>Live</span>
        <span>{Math.round((now - t0) / 1000)}s</span>
      </div>
      <AnimatePresence mode="popLayout">
        <motion.div key={run.message} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-2 text-sm">
          ▸ {run.message}
          <span className="animate-pulse">_</span>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/** Instant catalog picks immediately, then live verified finds as they land. */
function InstantTray({ run, ink }: { run: RunState; ink: string }) {
  const live = run.pages.filter((p) => p.state === "verified" && p.product).map((p) => p.product!) as VerifiedProduct[];
  const items: (CuratedProduct | VerifiedProduct)[] = [...(run.instant ?? []), ...live];
  if (!items.length) return null;
  return (
    <div className="absolute inset-x-0 bottom-0 z-30 px-4 pb-3">
      <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.2em] opacity-75">
        {run.instant?.length ?? 0} instant picks{live.length ? ` · ${live.length} live finds` : ""} · tap to view
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        <AnimatePresence initial={false}>
          {items.map((p) => (
            <motion.a
              key={p.url}
              href={p.url}
              target="_blank"
              rel="noopener noreferrer"
              layout
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex w-56 shrink-0 items-center gap-2 rounded-xl p-1.5 pr-3"
              style={{ background: `${ink}1f` }}
              title={"connection" in p ? p.connection : p.angle}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.images[0]} alt="" referrerPolicy="no-referrer" className="h-12 w-12 shrink-0 rounded-lg object-cover" />
              <div className="min-w-0 text-xs leading-tight">
                <div className="truncate font-bold">{p.name}</div>
                <div className="truncate opacity-75">
                  {formatPrice(p.price, p.currency) ?? p.domain} · {p.queryId === "instant" ? "instant" : "live"}
                </div>
              </div>
            </motion.a>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
