"use client";
import { AnimatePresence, motion } from "framer-motion";
import { useMemo, useRef, useState } from "react";
import CreativitySlider from "./CreativitySlider";
import Disclaimer from "./Disclaimer";
import Hero from "./Hero";
import Shapes from "./Shapes";
import TasteInput from "./TasteInput";
import { EXAMPLES } from "@/lib/examples";
import { parseSpotifyLink } from "@/lib/input";
import { CURRENCIES, type Currency, type WrapInput } from "@/lib/types";

const CURRENCY_SYMBOL: Record<Currency, string> = { GBP: "£", USD: "$", EUR: "€", CAD: "C$", AUD: "A$" };

/** The competition playlist ("Dancehall Queen"): pasting it plays the recorded demo instead of a live run. */
const DEMO_PLAYLIST_ID = "37i9dQZF1DX0cNYCfLOrsu";
const isDemoLink = (l: string) => parseSpotifyLink(l)?.id === DEMO_PLAYLIST_ID;

export default function Landing({
  onWrap,
  onDemo,
  initial,
}: {
  onWrap: (input: WrapInput) => void;
  onDemo?: () => void;
  initial?: WrapInput | null;
}) {
  const [link, setLink] = useState("");
  const [artists, setArtists] = useState<string[]>(initial?.artists ?? []);
  const [tracks, setTracks] = useState<string[]>(initial?.tracks ?? []);
  const [vibe, setVibe] = useState(initial?.vibe ?? "");
  const [name, setName] = useState(initial?.recipientName ?? "");
  const [budget, setBudget] = useState(initial?.budget ? String(initial.budget) : "");
  const [currency, setCurrency] = useState<Currency>(initial?.currency ?? "GBP");
  const [creativity, setCreativity] = useState(initial?.creativity ?? 40);
  const [error, setError] = useState<string | null>(null);
  const [activeExample, setActiveExample] = useState<string | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // First screen is the full-screen hero; coming back from a shop goes straight to the details.
  const [stage, setStage] = useState<"hero" | "details">(initial ? "details" : "hero");

  const spotify = useMemo(() => parseSpotifyLink(link), [link]);
  const linkLooksWrong = link.trim().length > 8 && !spotify;

  const submit = () => {
    if (onDemo && isDemoLink(link)) return onDemo();
    if (!artists.length && !tracks.length && !vibe.trim()) {
      setError(
        spotify
          ? "Add a few artists or songs you can see in their playlist, or describe the vibe, then wrap it."
          : "Add an artist or a song, describe their taste, or pick an example below.",
      );
      return;
    }
    const b = Number(budget);
    onWrap({
      artists,
      tracks,
      vibe: vibe.trim() || undefined,
      recipientName: name.trim() || undefined,
      budget: Number.isFinite(b) && b > 0 ? b : undefined,
      currency,
      creativity,
    });
  };

  const pickExample = (id: string) => {
    const ex = EXAMPLES.find((e) => e.id === id)!;
    setActiveExample(id);
    setArtists(ex.artists);
    setTracks(ex.tracks);
    setVibe("");
    setName(ex.recipientName);
    setBudget(String(ex.budget));
    setCurrency(ex.currency);
    setCreativity(ex.creativity);
    setError(null);
    setTimeout(() => buttonRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
  };

  if (stage === "hero") {
    return (
      <Hero
        onSubmit={(l) => {
          if (onDemo && isDemoLink(l)) return onDemo();
          setLink(l);
          setStage("details");
          window.scrollTo({ top: 0 });
        }}
        onSkip={() => {
          setStage("details");
          window.scrollTo({ top: 0 });
        }}
      />
    );
  }

  return (
    <main className="relative min-h-screen overflow-hidden">
      <div className="grain relative isolate overflow-hidden px-4 pb-20 pt-6 sm:px-8">
        <Shapes shape="blobs" colors={["#ff3d8b", "#7b5cff", "#ff8a00", "#3de0ff"]} opacity={0.55} />

        <header className="relative z-10 flex items-center justify-between gap-4 font-mono text-[11px] uppercase tracking-[0.2em]">
          <span className="rounded-full bg-white px-3 py-1 font-bold text-black">SWW</span>
          <span className="text-right opacity-80">Independent · unofficial · hackathon project</span>
        </header>

        <section className="relative z-10 mx-auto mt-6 flex max-w-6xl flex-col items-start gap-6 sm:flex-row sm:items-center">
          <button
            type="button"
            onClick={() => setStage("hero")}
            className="sww-logo h-28 w-[10.5rem] shrink-0 sm:h-36 sm:w-[13.5rem]"
            aria-label="Spotify Wrapped Wrapped: back to start"
          />
          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="max-w-3xl text-3xl font-bold leading-tight sm:text-5xl"
          >
            {spotify ? "Got it. Now, who’s on it?" : "Who do they listen to?"}
            <br />
            <span className="bg-gradient-to-r from-orange via-pink to-violet bg-clip-text text-transparent">Then we&apos;ll find the gifts.</span>
          </motion.p>
        </section>

        <motion.section
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="relative z-10 mx-auto mt-10 max-w-6xl rounded-[2.5rem] border-2 border-white/15 bg-[#17111f]/90 p-5 shadow-[0_30px_80px_rgba(0,0,0,0.5)] backdrop-blur sm:p-8"
        >
          <label className="block">
            <span className="font-mono text-xs uppercase tracking-[0.2em] text-white/70">01 · Their playlist</span>
            <input
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="Paste their Spotify playlist link"
              inputMode="url"
              className="mt-2 w-full rounded-full border-2 border-white/20 bg-black/40 px-6 py-5 text-xl text-white placeholder:text-white/40 focus:border-lime focus:outline-none sm:text-3xl"
            />
          </label>
          {linkLooksWrong && (
            <p className="mt-2 text-sm text-orange">That doesn&apos;t look like an open.spotify.com link, but you can still add artists, songs or a vibe below.</p>
          )}

          <AnimatePresence>
            {spotify && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden"
              >
                <div className="mt-5 grid gap-5 md:grid-cols-[1.1fr_1fr]">
                  <iframe
                    title="Spotify embed of the pasted link"
                    src={`https://open.spotify.com/embed/${spotify.kind}/${spotify.id}?utm_source=generator&theme=0`}
                    width="100%"
                    height="352"
                    allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                    loading="lazy"
                    className="rounded-2xl"
                  />
                  <div className="rounded-2xl bg-lime p-5 text-black">
                    <div className="font-display text-3xl uppercase leading-none">Quick, peek inside</div>
                    <p className="mt-3 text-sm leading-relaxed">
                      That&apos;s Spotify&apos;s official player. We deliberately don&apos;t pull the tracklist: Spotify&apos;s developer
                      policy forbids feeding Spotify content into AI models, and its API now only shares playlists the signed-in user
                      owns. So scroll it, then type in the artists or songs that jump out at you, or just describe the vibe. That&apos;s all we need.
                    </p>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="mt-7">
            <span className="font-mono text-xs uppercase tracking-[0.2em] text-white/70">
              02 · {spotify ? "What’s on it?" : "Or just tell us what they listen to"}
            </span>
            <div className="mt-2">
              <TasteInput
                artists={artists}
                tracks={tracks}
                onChange={(a, t) => {
                  setArtists(a);
                  setTracks(t);
                  setError(null);
                  setActiveExample(null);
                }}
                placeholder="Type an artist, “Artist - Song”, or a “song in quotes”, then press Enter"
              />
            </div>
            <label className="mt-4 block">
              <span className="font-mono text-xs uppercase tracking-[0.2em] text-white/70">
                Don&apos;t know the artists? Describe the vibe (optional)
              </span>
              <input
                value={vibe}
                onChange={(e) => {
                  setVibe(e.target.value);
                  setError(null);
                  setActiveExample(null);
                }}
                maxLength={300}
                placeholder="e.g. 90s shoegaze, rainy-day jazz, sad girl indie"
                className="mt-2 w-full rounded-2xl border-2 border-white/15 bg-black/30 px-4 py-3 text-lg focus:border-lime focus:outline-none"
              />
            </label>
          </div>

          <div className="mt-7 grid gap-5 md:grid-cols-[1fr_1fr_1.6fr]">
            <label className="block">
              <span className="font-mono text-xs uppercase tracking-[0.2em] text-white/70">03 · Their name (optional)</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={40}
                placeholder="e.g. Sam"
                className="mt-2 w-full rounded-2xl border-2 border-white/15 bg-black/30 px-4 py-3 text-lg focus:border-lime focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="font-mono text-xs uppercase tracking-[0.2em] text-white/70">04 · Budget per gift</span>
              <div className="mt-2 flex overflow-hidden rounded-2xl border-2 border-white/15 bg-black/30 focus-within:border-lime">
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as Currency)}
                  className="bg-transparent pl-3 pr-1 text-lg font-bold focus:outline-none"
                  aria-label="Currency"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c} className="bg-black">
                      {CURRENCY_SYMBOL[c]} {c}
                    </option>
                  ))}
                </select>
                <input
                  value={budget}
                  onChange={(e) => setBudget(e.target.value.replace(/[^\d.]/g, ""))}
                  inputMode="decimal"
                  placeholder="Any"
                  className="w-full bg-transparent px-3 py-3 text-lg focus:outline-none"
                  aria-label="Budget"
                />
              </div>
            </label>
            <div className="rounded-2xl bg-black/30 p-4">
              <CreativitySlider value={creativity} onChange={setCreativity} compact />
            </div>
          </div>

          <div className="mt-8 flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            <motion.button
              ref={buttonRef}
              type="button"
              onClick={submit}
              whileHover={{ scale: 1.04, rotate: -1 }}
              whileTap={{ scale: 0.96 }}
              className="relative overflow-hidden rounded-full bg-lime px-10 py-6 font-display text-3xl uppercase tracking-wide text-black shadow-[0_10px_0_#5f7a12] sm:text-5xl"
            >
              Wrap their Wrapped
            </motion.button>
            <p className="max-w-sm text-sm text-white/70">
              Researches the music with Context.dev, decodes their Gift DNA, then finds and verifies real products from real shops,
              live. Takes a minute or two.
            </p>
          </div>
          {error && (
            <motion.p initial={{ x: -8 }} animate={{ x: [8, -6, 4, 0] }} className="mt-4 font-bold text-orange" role="alert">
              {error}
            </motion.p>
          )}
        </motion.section>

        <section className="relative z-10 mx-auto mt-14 max-w-6xl">
          <div className="mb-4 font-mono text-xs uppercase tracking-[0.2em] text-white/70">Or try a contrasting demo taste</div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {EXAMPLES.map((ex, i) => (
              <motion.button
                key={ex.id}
                type="button"
                onClick={() => pickExample(ex.id)}
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0, rotate: activeExample === ex.id ? 0 : i % 2 ? 1.5 : -1.5 }}
                whileHover={{ y: -6, rotate: 0 }}
                transition={{ delay: 0.3 + i * 0.08 }}
                className={`relative overflow-hidden rounded-3xl p-5 text-left ${activeExample === ex.id ? "ring-4 ring-white" : ""}`}
                style={{ background: `linear-gradient(135deg, ${ex.colors[0]}, ${ex.colors[1]})` }}
              >
                <div className="font-display text-3xl uppercase leading-none text-white drop-shadow">{ex.label}</div>
                <div className="mt-2 text-sm font-semibold text-white/90">{ex.vibe}</div>
                <div className="mt-4 text-xs text-white/85">{ex.artists.join(" · ")}</div>
              </motion.button>
            ))}
          </div>
        </section>

        <footer className="relative z-10 mx-auto mt-16 max-w-6xl border-t border-white/10 pt-6">
          <Disclaimer />
        </footer>
      </div>
    </main>
  );
}
