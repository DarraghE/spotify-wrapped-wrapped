"use client";
import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import { parseTasteText } from "@/lib/input";

const CHIP_COLORS = ["var(--lime)", "var(--pink)", "var(--cyan)", "var(--orange)", "var(--violet)"];

export default function TasteInput({
  artists,
  tracks,
  onChange,
  placeholder,
}: {
  artists: string[];
  tracks: string[];
  onChange: (artists: string[], tracks: string[]) => void;
  placeholder: string;
}) {
  const [draft, setDraft] = useState("");

  const commit = (text: string) => {
    const parsed = parseTasteText(text);
    if (!parsed.artists.length && !parsed.tracks.length) return;
    const lower = new Set(artists.map((a) => a.toLowerCase()));
    const lowerT = new Set(tracks.map((t) => t.toLowerCase()));
    onChange(
      [...artists, ...parsed.artists.filter((a) => !lower.has(a.toLowerCase()))].slice(0, 20),
      [...tracks, ...parsed.tracks.filter((t) => !lowerT.has(t.toLowerCase()))].slice(0, 30),
    );
    setDraft("");
  };

  return (
    <div className="rounded-3xl border-2 border-white/15 bg-black/30 p-3 focus-within:border-lime">
      <div className="flex flex-wrap gap-2">
        <AnimatePresence>
          {artists.map((a, i) => (
            <motion.button
              type="button"
              key={a}
              layout
              initial={{ scale: 0.4, opacity: 0, rotate: -8 }}
              animate={{ scale: 1, opacity: 1, rotate: 0 }}
              exit={{ scale: 0.4, opacity: 0 }}
              onClick={() => onChange(artists.filter((x) => x !== a), tracks)}
              className="group rounded-full px-4 py-2 text-sm font-bold text-black"
              style={{ background: CHIP_COLORS[i % CHIP_COLORS.length] }}
              aria-label={`Remove ${a}`}
            >
              {a} <span className="opacity-50 group-hover:opacity-100">×</span>
            </motion.button>
          ))}
          {tracks.map((t) => (
            <motion.button
              type="button"
              key={"t-" + t}
              layout
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.4, opacity: 0 }}
              onClick={() => onChange(artists, tracks.filter((x) => x !== t))}
              className="rounded-full border border-white/30 px-3 py-2 text-sm italic text-white/85"
              aria-label={`Remove song ${t}`}
            >
              ♪ {t} <span className="opacity-50">×</span>
            </motion.button>
          ))}
        </AnimatePresence>
        <input
          value={draft}
          onChange={(e) => {
            const v = e.target.value;
            if (v.endsWith(",")) commit(v.slice(0, -1));
            else setDraft(v);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit(draft);
            } else if (e.key === "Backspace" && !draft && artists.length) {
              onChange(artists.slice(0, -1), tracks);
            }
          }}
          onBlur={() => draft.trim() && commit(draft)}
          onPaste={(e) => {
            const text = e.clipboardData.getData("text");
            if (/\n|,/.test(text)) {
              e.preventDefault();
              commit(text);
            }
          }}
          placeholder={artists.length ? "Add another…" : placeholder}
          className="min-w-[12rem] flex-1 bg-transparent px-3 py-2 text-lg text-white placeholder:text-white/40 focus:outline-none"
          aria-label="Artists and songs"
        />
      </div>
    </div>
  );
}
