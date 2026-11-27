"use client";
import { useState } from "react";
import { parseSpotifyLink } from "@/lib/input";
import "./hero.css";

/* ---------- static art, computed once ---------- */

const RAINBOW = ["#ff2a6d", "#ff7a1a", "#ffd400", "#3ee86b", "#1fb6ff", "#7b3dff"];

/** A rainbow "tube": one path stroked several times, widest first. */
function Tube({ d, w }: { d: string; w: number }) {
  return (
    <>
      <path d={d} fill="none" stroke="#000" strokeWidth={w + 8} strokeLinecap="round" opacity={0.6} />
      {RAINBOW.map((c, i) => (
        <path key={c} d={d} fill="none" stroke={c} strokeWidth={w * (1 - i / RAINBOW.length)} strokeLinecap="round" />
      ))}
    </>
  );
}

/** Snap a sampled curve to a grid so it reads as 8-bit. */
function pixelCells(f: (t: number) => [number, number], cell: number, samples: number) {
  const seen = new Set<string>();
  const out: [number, number][] = [];
  for (let i = 0; i <= samples; i++) {
    const [x, y] = f(i / samples);
    const gx = Math.round(x / cell) * cell;
    const gy = Math.round(y / cell) * cell;
    const k = `${gx},${gy}`;
    if (!seen.has(k)) {
      seen.add(k);
      out.push([gx, gy]);
    }
  }
  return out;
}

const polyline =
  (pts: [number, number][]) =>
  (t: number): [number, number] => {
    const n = pts.length - 1;
    const s = Math.min(n - 1e-9, t * n);
    const i = Math.floor(s);
    const u = s - i;
    return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * u, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * u];
  };

const ZIG = pixelCells(
  polyline([[10, 150], [50, 30], [90, 110], [130, 40], [170, 150], [220, 20], [270, 100], [320, 40], [370, 150]]),
  12,
  2000,
);

const STAR = ["....#....", "....#....", "....#....", "...###...", "#########", "...###...", "....#....", "....#....", "....#...."];
function starCells(cx: number, cy: number, cell: number) {
  const out: [number, number][] = [];
  STAR.forEach((row, y) => [...row].forEach((c, x) => c === "#" && out.push([cx + (x - 4) * cell, cy + (y - 4) * cell])));
  return out;
}
const STAR_BIG = starCells(88, 58, 9);
const STAR_SMALL = starCells(30, 122, 5);

function Cells({ cells, size, fill }: { cells: [number, number][]; size: number; fill: string }) {
  return (
    <g fill={fill}>
      {cells.map(([x, y]) => (
        <rect key={`${x},${y}`} x={x} y={y} width={size} height={size} />
      ))}
    </g>
  );
}

/* ---------- hero ---------- */

export default function Hero({ onSubmit, onSkip }: { onSubmit: (link: string) => void; onSkip: () => void }) {
  const [link, setLink] = useState("");
  const [tried, setTried] = useState(false);

  const value = link.trim();
  const parsed = value ? parseSpotifyLink(value) : null;
  const wrong = !!value && !parsed && (tried || value.length > 8);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (parsed) onSubmit(value);
  };

  let status: React.ReactNode = null;
  if (parsed) status = <span className="swh-ok">✦ {parsed.kind[0].toUpperCase() + parsed.kind.slice(1)} found. Ready to unwrap.</span>;
  else if (wrong) status = <span className="swh-err">That doesn&rsquo;t look like a Spotify playlist link yet.</span>;
  else if (tried && !value) status = <span className="swh-err">Paste a playlist link first.</span>;
  else if (!value)
    status = (
      <button type="button" className="swh-skip" onClick={onSkip}>
        No link? Type their artists instead
      </button>
    );

  return (
    <main className="swh-hero">
      {/* edge art */}
      <div className={`swh-side swh-arcs`} aria-hidden />
      <div className={`swh-side swh-sq-blue`} aria-hidden />
      <svg className={`swh-side swh-zig`} viewBox="0 0 380 150" shapeRendering="crispEdges" aria-hidden>
        <Cells cells={ZIG} size={12} fill="#57f25a" />
      </svg>
      <svg className={`swh-side swh-ribbon`} viewBox="0 0 300 900" aria-hidden>
        <Tube d="M 340 -40 C 120 80, 60 240, 170 360 S 290 560, 150 680 S 120 880, 340 960" w={46} />
      </svg>
      <div className={`swh-side swh-chrome`} aria-hidden>
        <i />
        <i />
        <i />
        <i />
        <i />
        <i />
      </div>
      <svg className={`swh-side swh-stars`} viewBox="0 0 150 150" shapeRendering="crispEdges" aria-hidden>
        <Cells cells={STAR_BIG} size={9} fill="#e9ff3b" />
        <Cells cells={STAR_SMALL} size={5} fill="#fff8ec" />
      </svg>

      {/* centre */}
      <div className="swh-art" role="img" aria-label="Spotify Wrapped Wrapped">
        <div className="swh-logo" />
        <div className="swh-block" />
      </div>

      <h1 className="swh-title">
        Turn their playlist into the <em>perfect gift.</em>
      </h1>

      <form className="swh-form" onSubmit={submit} noValidate>
        <label className={`swh-field ${wrong ? "swh-bad" : ""}`}>
          <span className="swh-sr-only">Spotify playlist link</span>
          <input
            className="swh-input"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            placeholder="Paste a playlist link"
            autoFocus
          />
          <button type="submit" className="swh-go">
            Unwrap<span className="swh-long"> gifts</span> &rarr;
          </button>
        </label>
        <p className="swh-status" aria-live="polite">
          {status}
        </p>
      </form>
    </main>
  );
}
