"use client";
import { motion } from "framer-motion";
import { levelFromCreativity, type Level } from "@/lib/types";

const COPY: Record<Level, { name: string; hint: string }> = {
  familiar: { name: "Predictable", hint: "Gifts that obviously fit the vibe" },
  adjacent: { name: "Inspired", hint: "One step sideways: materials, eras, rituals" },
  lateral: { name: "Lateral", hint: "Through movements, places and influences" },
  unhinged: { name: "Unhinged", hint: "Abstract leaps you can still defend" },
};

export default function CreativitySlider({
  value,
  onChange,
  onCommit,
  colors = ["var(--cyan)", "var(--pink)"],
  compact = false,
  busy = false,
}: {
  value: number;
  onChange: (v: number) => void;
  onCommit?: (v: number) => void;
  colors?: [string, string];
  compact?: boolean;
  busy?: boolean;
}) {
  const level = levelFromCreativity(value);
  return (
    <div className="w-full">
      <div className="mb-3 flex items-end justify-between gap-4">
        <div>
          <div className={`font-mono uppercase tracking-widest opacity-70 ${compact ? "text-[10px]" : "text-xs"}`}>Creativity</div>
          <motion.div
            key={level}
            initial={{ y: 12, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            className={`font-display uppercase leading-none ${compact ? "text-2xl" : "text-4xl"}`}
          >
            {COPY[level].name}
            {busy && <span className="ml-3 inline-block animate-pulse align-middle text-base">● searching</span>}
          </motion.div>
        </div>
        <div className={`text-right opacity-80 ${compact ? "text-xs" : "text-sm"} max-w-[14rem]`}>{COPY[level].hint}</div>
      </div>
      <input
        aria-label="Creativity: from Predictable to Unhinged"
        type="range"
        min={0}
        max={100}
        step={1}
        value={value}
        className="wrap-range"
        style={{ ["--track-a" as string]: colors[0], ["--track-b" as string]: colors[1] }}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={(e) => onCommit?.(Number((e.target as HTMLInputElement).value))}
        onKeyUp={(e) => onCommit?.(Number((e.target as HTMLInputElement).value))}
      />
      <div className="mt-2 flex justify-between font-mono text-[11px] uppercase tracking-widest opacity-70">
        <span>Predictable</span>
        <span>Unhinged</span>
      </div>
    </div>
  );
}
