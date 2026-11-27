"use client";
import { motion } from "framer-motion";
import type { Shape } from "@/lib/types";

const SPOTS = [
  { x: "-8%", y: "-10%", s: 420, r: 0 },
  { x: "70%", y: "-14%", s: 360, r: 40 },
  { x: "82%", y: "55%", s: 460, r: 120 },
  { x: "-12%", y: "62%", s: 380, r: 200 },
  { x: "38%", y: "78%", s: 240, r: 280 },
  { x: "45%", y: "8%", s: 160, r: 90 },
];

function ShapeSvg({ shape, color, size }: { shape: Shape; color: string; size: number }) {
  switch (shape) {
    case "circles":
      return (
        <svg width={size} height={size} viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="48" fill="none" stroke={color} strokeWidth="6" />
          <circle cx="50" cy="50" r="30" fill="none" stroke={color} strokeWidth="6" />
          <circle cx="50" cy="50" r="12" fill={color} />
        </svg>
      );
    case "stars":
      return (
        <svg width={size} height={size} viewBox="0 0 100 100">
          <path d="M50 0 L60 38 L100 50 L60 62 L50 100 L40 62 L0 50 L40 38 Z" fill={color} />
        </svg>
      );
    case "grid":
      return (
        <svg width={size} height={size} viewBox="0 0 100 100">
          {[0, 1, 2, 3, 4].map((i) =>
            [0, 1, 2, 3, 4].map((j) => <rect key={`${i}${j}`} x={i * 21} y={j * 21} width="14" height="14" fill={color} />),
          )}
        </svg>
      );
    case "waves":
      return (
        <svg width={size} height={size} viewBox="0 0 100 100">
          {[18, 38, 58, 78].map((y) => (
            <path key={y} d={`M0 ${y} Q 12.5 ${y - 12} 25 ${y} T 50 ${y} T 75 ${y} T 100 ${y}`} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" />
          ))}
        </svg>
      );
    case "shards":
      return (
        <svg width={size} height={size} viewBox="0 0 100 100">
          <polygon points="0,100 40,0 62,70" fill={color} />
          <polygon points="58,20 100,8 80,100" fill={color} opacity="0.6" />
        </svg>
      );
    case "blobs":
    default:
      return (
        <svg width={size} height={size} viewBox="0 0 200 200">
          <path
            fill={color}
            d="M47.7,-62.4C60.1,-52.9,67.6,-36.6,72.1,-19.4C76.6,-2.2,78.1,15.9,71.4,30.5C64.7,45.2,49.8,56.4,33.6,63.9C17.4,71.4,-0.1,75.2,-18.4,72.4C-36.7,69.7,-55.8,60.4,-66.7,45.3C-77.6,30.2,-80.4,9.3,-76.1,-9.6C-71.8,-28.6,-60.4,-45.6,-45.4,-55.1C-30.4,-64.6,-15.2,-66.7,1.4,-68.6C18,-70.5,35.3,-71.9,47.7,-62.4Z"
            transform="translate(100 100)"
          />
        </svg>
      );
  }
}

export default function Shapes({
  shape = "blobs",
  colors,
  opacity = 0.9,
  count = 6,
}: {
  shape?: Shape;
  colors: string[];
  opacity?: number;
  count?: number;
}) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {SPOTS.slice(0, count).map((spot, i) => (
        <motion.div
          key={`${shape}-${i}`}
          className="absolute"
          style={{ left: spot.x, top: spot.y, opacity }}
          initial={{ scale: 0, rotate: spot.r - 60 }}
          animate={{
            scale: [1, 1.08, 0.96, 1],
            rotate: [spot.r, spot.r + 25, spot.r - 15, spot.r],
            x: [0, 18, -12, 0],
            y: [0, -14, 10, 0],
          }}
          transition={{ duration: 14 + i * 2, repeat: Infinity, ease: "easeInOut", delay: i * 0.12 }}
        >
          <ShapeSvg shape={shape} color={colors[i % colors.length]} size={spot.s} />
        </motion.div>
      ))}
    </div>
  );
}
