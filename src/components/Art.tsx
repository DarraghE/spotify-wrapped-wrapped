/* The shared visual vocabulary: rainbow tubes, 8-bit pixel shapes, chrome bars, record arcs. */

export const RAINBOW = ["#ff2a6d", "#ff7a1a", "#ffd400", "#3ee86b", "#1fb6ff", "#7b3dff"];

/** A rainbow "tube": one path stroked several times, widest first. */
export function Tube({ d, w }: { d: string; w: number }) {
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

export const ZIG = pixelCells(
  polyline([[10, 150], [50, 30], [90, 110], [130, 40], [170, 150], [220, 20], [270, 100], [320, 40], [370, 150]]),
  12,
  2000,
);

const STAR = ["....#....", "....#....", "....#....", "...###...", "#########", "...###...", "....#....", "....#....", "....#...."];
export function starCells(cx: number, cy: number, cell: number) {
  const out: [number, number][] = [];
  STAR.forEach((row, y) => [...row].forEach((c, x) => c === "#" && out.push([cx + (x - 4) * cell, cy + (y - 4) * cell])));
  return out;
}

export function Cells({ cells, size, fill }: { cells: [number, number][]; size: number; fill: string }) {
  return (
    <g fill={fill}>
      {cells.map(([x, y]) => (
        <rect key={`${x},${y}`} x={x} y={y} width={size} height={size} />
      ))}
    </g>
  );
}

const STAR_BIG = starCells(88, 58, 9);
const STAR_SMALL = starCells(30, 122, 5);

export function PixelStars({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 150 150" shapeRendering="crispEdges" aria-hidden>
      <Cells cells={STAR_BIG} size={9} fill="#e9ff3b" />
      <Cells cells={STAR_SMALL} size={5} fill="#fff8ec" />
    </svg>
  );
}

export function PixelZig({ className, fill = "#57f25a" }: { className?: string; fill?: string }) {
  return (
    <svg className={className} viewBox="0 0 380 150" shapeRendering="crispEdges" aria-hidden>
      <Cells cells={ZIG} size={12} fill={fill} />
    </svg>
  );
}

export function RainbowRibbon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 300 900" aria-hidden>
      <Tube d="M 340 -40 C 120 80, 60 240, 170 360 S 290 560, 150 680 S 120 880, 340 960" w={46} />
    </svg>
  );
}

export function Chrome({ className }: { className?: string }) {
  return (
    <div className={`chrome ${className ?? ""}`} aria-hidden>
      <i />
      <i />
      <i />
      <i />
      <i />
      <i />
    </div>
  );
}
