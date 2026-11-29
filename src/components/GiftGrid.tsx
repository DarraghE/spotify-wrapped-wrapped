"use client";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { formatPrice } from "@/lib/money";
import type { Gift } from "@/lib/types";

/**
 * A masonry feed. Each image is preloaded before its card appears, so cards
 * arrive fully formed (no blank boxes, no broken images) and we know their real
 * shape. Placement is "shortest column first", computed from known shapes, so
 * appending more gifts never moves the ones already on screen.
 */

type Shaped = { gift: Gift; aspect: number };

// Each card sits on a hard shadow in one of the rainbow colours.
const SHADOWS = ["#1f9a4b", "#ff2a6d", "#ff7a1a", "#1fb6ff", "#7b3dff", "#ffd400"];
const shadowFor = (id: string) => SHADOWS[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % SHADOWS.length];

function useColumns(ref: React.RefObject<HTMLDivElement | null>) {
  const [cols, setCols] = useState(4);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      setCols(w < 560 ? 2 : w < 900 ? 3 : w < 1320 ? 4 : 5);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return cols;
}

/** Loads images in the background and reports each gift once its image is ready. */
function usePreloaded(gifts: Gift[]) {
  const [ready, setReady] = useState<Shaped[]>([]);
  const started = useRef(new Set<string>());
  useEffect(() => {
    for (const gift of gifts) {
      if (started.current.has(gift.id)) continue;
      started.current.add(gift.id);
      const img = new Image();
      img.referrerPolicy = "no-referrer";
      img.decoding = "async";
      const timer = setTimeout(() => (img.src = ""), 15000);
      img.onload = () => {
        clearTimeout(timer);
        if (img.naturalWidth < 80) return; // tracking pixels, placeholders
        const aspect = Math.min(1.25, Math.max(0.72, img.naturalWidth / img.naturalHeight));
        setReady((r) => [...r, { gift, aspect }]);
      };
      img.onerror = () => clearTimeout(timer);
      img.src = gift.image;
    }
  }, [gifts]);
  return ready;
}

export default function GiftGrid({
  gifts,
  visible,
  loading,
  onCount,
}: {
  gifts: Gift[];
  visible: (g: Gift) => boolean;
  loading: boolean;
  onCount?: (n: number) => void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const cols = useColumns(wrap);
  const ready = usePreloaded(gifts);
  const shown = useMemo(() => ready.filter((s) => visible(s.gift)), [ready, visible]);

  useEffect(() => onCount?.(shown.length), [shown.length, onCount]);

  const columns = useMemo(() => {
    const out: { items: Shaped[]; h: number }[] = Array.from({ length: cols }, () => ({ items: [], h: 0 }));
    for (const s of shown) {
      let best = 0;
      for (let i = 1; i < cols; i++) if (out[i].h < out[best].h - 0.01) best = i;
      out[best].items.push(s);
      out[best].h += 1 / s.aspect + 0.62; // image height + text block, in column widths
    }
    return out;
  }, [shown, cols]);

  // Skeletons go into the shortest columns so the grid stays level while loading.
  const skeletons = loading ? Math.max(cols, shown.length < 8 ? cols * 2 : cols) : 0;
  const skeletonCols = useMemo(() => {
    const hs = columns.map((c, i) => ({ i, h: c.h }));
    const per = new Array(cols).fill(0);
    for (let k = 0; k < skeletons; k++) {
      hs.sort((a, b) => a.h - b.h);
      per[hs[0].i]++;
      hs[0].h += 1.6;
    }
    return per;
  }, [columns, cols, skeletons]);

  return (
    <div className="grid" ref={wrap} style={{ "--cols": cols } as React.CSSProperties}>
      {columns.map((c, ci) => (
        <div className="grid-col" key={ci}>
          {c.items.map((s) => (
            <GiftCard key={s.gift.id} gift={s.gift} aspect={s.aspect} />
          ))}
          {Array.from({ length: skeletonCols[ci] }, (_, k) => (
            <SkeletonCard key={`s${k}`} tall={(ci + k) % 3 === 0} />
          ))}
        </div>
      ))}
    </div>
  );
}

const GiftCard = memo(function GiftCard({ gift, aspect }: { gift: Gift; aspect: number }) {
  const price = gift.price != null ? `${gift.priceFrom ? "from " : ""}${formatPrice(gift.price, gift.currency)}` : null;
  return (
    <a className="card" href={gift.url} target="_blank" rel="noopener noreferrer" title={`${gift.title} — ${gift.store}`} style={{ "--sh": shadowFor(gift.id) } as React.CSSProperties}>
      <div className="card-img" style={{ aspectRatio: aspect }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={gift.image} alt={gift.title} referrerPolicy="no-referrer" decoding="async" />
        {gift.image2 && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="card-img-alt" src={gift.image2} alt="" referrerPolicy="no-referrer" loading="lazy" decoding="async" onError={(e) => e.currentTarget.remove()} />
        )}
        <span className="card-open" aria-hidden>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M7 17 17 7M9 7h8v8" />
          </svg>
        </span>
      </div>
      <div className="card-body">
        <div className="card-meta">
          <span className="card-store">{gift.store}</span>
          {price && <span className="card-price">{price}</span>}
        </div>
        <h3 className="card-title">{gift.title}</h3>
        <p className="card-why">
          <span className="card-why-mark" aria-hidden>✦</span> {gift.why}
        </p>
      </div>
    </a>
  );
});

function SkeletonCard({ tall }: { tall: boolean }) {
  return (
    <div className="card card--skeleton" aria-hidden>
      <div className="card-img shimmer" style={{ aspectRatio: tall ? 0.8 : 1 }} />
      <div className="card-body">
        <div className="sk-line shimmer" style={{ width: "40%" }} />
        <div className="sk-line shimmer" style={{ width: "85%" }} />
        <div className="sk-line shimmer" style={{ width: "65%" }} />
      </div>
    </div>
  );
}
