"use client";
import { AnimatePresence, motion } from "framer-motion";
import CreativitySlider from "./CreativitySlider";
import Disclaimer from "./Disclaimer";
import ProductCard from "./ProductCard";
import Shapes from "./Shapes";
import { tasteLabels } from "@/lib/input";
import { themeVars, UPPERCASE_DISPLAY } from "@/lib/theme";
import { levelFromCreativity, levelIndex, type GiftDNA, type Layout, type RunStats, type Shop as ShopT, type WrapInput } from "@/lib/types";

const GRID: Record<Layout, string> = {
  editorial: "grid gap-x-10 gap-y-16 md:grid-cols-2",
  brutalist: "grid gap-6 sm:grid-cols-2 lg:grid-cols-3",
  collage: "columns-1 gap-8 sm:columns-2 lg:columns-3",
  gallery: "grid gap-x-12 gap-y-20 sm:grid-cols-2 lg:grid-cols-3",
  rave: "grid gap-6 sm:grid-cols-2 lg:grid-cols-3",
};

export default function Shop({
  shop,
  dna,
  input,
  creativity,
  onCreativity,
  onCommit,
  busy,
  liveNote,
  stats,
  onRestart,
}: {
  shop: ShopT;
  dna: GiftDNA;
  input: WrapInput;
  creativity: number;
  onCreativity: (v: number) => void;
  onCommit: (v: number) => void;
  busy: boolean;
  liveNote: string | null;
  stats: RunStats | null;
  onRestart: () => void;
}) {
  const t = dna.theme;
  const layout = t.layout;
  const upper = UPPERCASE_DISPLAY.has(t.displayFont);
  const tt = upper ? "uppercase" : "";
  const target = levelIndex(levelFromCreativity(creativity));

  // Show the products whose creativity level sits closest to the slider.
  const visible = shop.products
    .map((p, i) => ({ p, i, d: Math.abs(levelIndex(p.level) - target) }))
    .filter(({ d }) => d <= 1)
    .sort((a, b) => a.d - b.d || a.i - b.i)
    .map(({ p }) => p);
  const hiddenCount = shop.products.length - visible.length;

  let running = 0;
  const sections = shop.sections
    .map((s) => ({ s, items: visible.filter((p) => p.sectionId === s.id) }))
    .filter((x) => x.items.length);
  const orphans = visible.filter((p) => !shop.sections.some((s) => s.id === p.sectionId));
  if (orphans.length) sections.push({ s: { id: "_more", title: "Also in the bag", blurb: "" }, items: orphans });

  const display = { fontFamily: "var(--font-d)" } as const;
  const name = input.recipientName;

  return (
    <motion.main initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8 }} style={themeVars(t)} className="relative min-h-screen overflow-x-hidden">
      {/* Top bar */}
      <div className="relative z-20 flex items-center justify-between gap-4 border-b px-4 py-3 font-mono text-[11px] uppercase tracking-[0.2em] sm:px-8" style={{ borderColor: "color-mix(in srgb, var(--ink) 20%, transparent)" }}>
        <span>
          Spotify Wrapped Wrapped <span className="opacity-60">· unofficial</span>
        </span>
        <button type="button" onClick={onRestart} className="rounded-full px-3 py-1 hover:opacity-70" style={{ border: "1px solid color-mix(in srgb, var(--ink) 40%, transparent)" }}>
          Wrap someone else
        </button>
      </div>

      {/* Hero */}
      <header className={`grain relative overflow-hidden px-4 pb-14 pt-10 sm:px-8 ${layout === "gallery" ? "text-center" : ""}`}>
        <Shapes shape={t.shape} colors={[t.palette.accent, t.palette.accent2, t.palette.surface]} opacity={layout === "gallery" ? 0.18 : 0.4} count={layout === "gallery" ? 3 : 6} />
        <div className="relative z-10 mx-auto max-w-7xl">
          <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="font-mono text-xs uppercase tracking-[0.3em]">
            {name ? `A shop wrapped for ${name}` : "A shop wrapped for them"} · from {tasteLabels(input).slice(0, 3).join(", ")}
            {tasteLabels(input).length > 3 ? " & more" : ""}
          </motion.div>
          <motion.h1
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ type: "spring", stiffness: 70, delay: 0.1 }}
            className={`mt-4 break-words leading-[0.8] ${tt} ${layout === "rave" ? "italic" : ""}`}
            style={{
              ...display,
              fontSize: "clamp(4rem, 17vw, 15rem)",
              color: layout === "brutalist" ? "var(--ink)" : "var(--accent)",
              textShadow: layout === "rave" ? "0 0 40px var(--accent)" : undefined,
              WebkitTextStroke: layout === "brutalist" ? "2px var(--ink)" : undefined,
            }}
          >
            {t.heroWord}
          </motion.h1>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4 }} className={`mt-4 flex flex-wrap items-end gap-x-8 gap-y-3 ${layout === "gallery" ? "justify-center" : ""}`}>
            <h2 className={`text-4xl leading-none sm:text-6xl ${tt}`} style={display}>
              {t.shopName}
            </h2>
            <p className="max-w-md text-lg opacity-90">{t.shopTagline}</p>
          </motion.div>
          <div className={`mt-8 flex flex-wrap gap-2 ${layout === "gallery" ? "justify-center" : ""}`}>
            {[dna.aestheticName, ...dna.strands.flatMap((s) => s.values.slice(0, 1)), ...dna.eras.slice(0, 1)].slice(0, 7).map((chip, i) => (
              <motion.span
                key={chip + i}
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ delay: 0.5 + i * 0.06 }}
                className={`px-3 py-1 text-sm font-semibold ${layout === "brutalist" ? "border-2 border-[var(--ink)] font-mono uppercase" : "rounded-full"}`}
                style={i === 0 ? { background: "var(--accent)", color: "var(--bg)" } : { background: "color-mix(in srgb, var(--ink) 10%, transparent)" }}
              >
                {chip}
              </motion.span>
            ))}
          </div>
        </div>
      </header>

      {layout === "rave" && <Marquee text={`${t.heroWord} · ${dna.aestheticName} · `} />}

      {/* Creativity control */}
      <section className="sticky top-0 z-30 px-4 py-4 backdrop-blur-md sm:px-8" style={{ background: "color-mix(in srgb, var(--bg) 82%, transparent)" }}>
        <div className="mx-auto grid max-w-7xl items-center gap-4 md:grid-cols-[1.4fr_1fr]">
          <CreativitySlider value={creativity} onChange={onCreativity} onCommit={onCommit} colors={["var(--accent2)", "var(--accent)"]} compact busy={busy} />
          <div className="text-sm opacity-90 md:text-right">
            <AnimatePresence mode="wait">
              <motion.div key={liveNote ?? visible.length} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                {liveNote ??
                  `${visible.length} gifts at this setting${hiddenCount ? ` · ${hiddenCount} more if you move the slider` : ""}`}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </section>

      {/* Products */}
      <div className="relative z-10 mx-auto max-w-7xl px-4 pb-24 pt-10 sm:px-8">
        {sections.map(({ s, items }) => (
          <section key={s.id} className="mb-20">
            <div className={`mb-10 ${layout === "gallery" ? "text-center" : "flex flex-wrap items-end justify-between gap-4"} ${layout === "brutalist" ? "border-b-[3px] border-[var(--ink)] pb-3" : ""}`}>
              <h2 className={`text-4xl leading-none sm:text-6xl ${tt}`} style={display}>
                {s.title}
              </h2>
              {s.blurb && <p className={`max-w-md opacity-85 ${layout === "gallery" ? "mx-auto mt-3" : ""}`}>{s.blurb}</p>}
            </div>
            <div className={GRID[layout]}>
              <AnimatePresence>
                {items.map((p) => (
                  <ProductCard key={p.id} product={p} layout={layout} index={running++} upper={upper} />
                ))}
              </AnimatePresence>
            </div>
          </section>
        ))}
        {!visible.length && (
          <div className="py-20 text-center text-xl opacity-80">{busy ? "Digging for gifts at this setting…" : "Nothing at this setting yet. Let go of the slider to search."}</div>
        )}
      </div>

      <footer className="relative z-10 border-t px-4 py-10 sm:px-8" style={{ borderColor: "color-mix(in srgb, var(--ink) 20%, transparent)" }}>
        <div className="mx-auto max-w-7xl">
          {stats && (
            <p className="mb-4 font-mono text-xs uppercase tracking-widest">
              Discovered live with Context.dev: {stats.searches} searches · {stats.pagesChecked} product pages checked · {stats.verified} verified
              {stats.credits ? ` · ${stats.credits} credits` : ""} · {Math.round(stats.ms / 1000)}s
            </p>
          )}
          <Disclaimer />
        </div>
      </footer>
    </motion.main>
  );
}

function Marquee({ text }: { text: string }) {
  const row = Array(8).fill(text).join("");
  return (
    <div className="overflow-hidden border-y-2 py-3" style={{ borderColor: "var(--accent)", background: "var(--accent)", color: "var(--bg)" }}>
      <div className="marquee whitespace-nowrap text-3xl uppercase" style={{ fontFamily: "var(--font-d)" }}>
        {row}
        {row}
      </div>
    </div>
  );
}
