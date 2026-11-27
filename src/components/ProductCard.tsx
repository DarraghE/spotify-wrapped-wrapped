"use client";
import { motion } from "framer-motion";
import { useState } from "react";
import { formatPrice } from "@/lib/theme";
import type { CuratedProduct, Layout } from "@/lib/types";

const LEVEL_LABEL = { familiar: "Predictable", adjacent: "Inspired", lateral: "Lateral", unhinged: "Unhinged" } as const;

function ProductImage({ product, className }: { product: CuratedProduct; className: string }) {
  const [i, setI] = useState(0);
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className={`${className} flex items-center justify-center p-4 text-center text-xs opacity-70`} style={{ background: "var(--surface)" }}>
        Image blocked by {product.domain}. See it on the retailer&apos;s page.
      </div>
    );
  }
  return (
    // Retailer images are hotlinked exactly as found on the verified product page.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={product.images[i]}
      alt={product.name}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => (i + 1 < product.images.length ? setI(i + 1) : setFailed(true))}
      className={`${className} object-cover`}
    />
  );
}

function BuyLink({ product, className, style }: { product: CuratedProduct; className?: string; style?: React.CSSProperties }) {
  return (
    <a href={product.url} target="_blank" rel="noopener noreferrer" className={className} style={style}>
      Buy at {product.domain} ↗
    </a>
  );
}

export default function ProductCard({
  product,
  layout,
  index,
  upper,
}: {
  product: CuratedProduct;
  layout: Layout;
  index: number;
  upper: boolean;
}) {
  const price = formatPrice(product.price, product.currency);
  const retailer = product.brand && !product.domain.includes(product.brand.toLowerCase().replace(/\s+/g, "")) ? `${product.brand} · ${product.domain}` : product.domain;
  const display = { fontFamily: "var(--font-d)" } as const;
  const tt = upper ? "uppercase" : "";

  const enter = {
    initial: { opacity: 0, y: 40 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, margin: "-40px" },
    transition: { delay: (index % 3) * 0.08, type: "spring" as const, stiffness: 90, damping: 16 },
  };

  if (layout === "brutalist") {
    return (
      <motion.article {...enter} className="group flex flex-col border-[3px] border-[var(--ink)] bg-[var(--surface)] transition-shadow hover:shadow-[10px_10px_0_var(--accent)]">
        <div className="flex items-center justify-between border-b-[3px] border-[var(--ink)] px-3 py-2 font-mono text-xs uppercase">
          <span>#{String(index + 1).padStart(3, "0")}</span>
          <span>{LEVEL_LABEL[product.level]}</span>
        </div>
        <ProductImage product={product} className="aspect-square w-full border-b-[3px] border-[var(--ink)] grayscale-[30%] transition group-hover:grayscale-0" />
        <div className="flex flex-1 flex-col p-4">
          <h3 className={`text-2xl leading-none ${tt}`} style={display}>
            {product.name}
          </h3>
          <div className="mt-2 font-mono text-xs uppercase opacity-80">{retailer}</div>
          <p className="mt-3 flex-1 font-mono text-sm">{product.connection}</p>
          <div className="mt-4 flex items-stretch border-[3px] border-[var(--ink)]">
            <span className="flex items-center bg-[var(--ink)] px-3 font-mono text-lg font-bold text-[var(--bg)]">{price ?? "—"}</span>
            <BuyLink product={product} className="flex-1 bg-[var(--accent)] px-3 py-2 text-center font-mono text-sm font-bold uppercase text-[var(--bg)] hover:bg-[var(--accent2)]" />
          </div>
          {!price && <div className="mt-1 font-mono text-[10px] uppercase opacity-60">Price shown on retailer site</div>}
        </div>
      </motion.article>
    );
  }

  if (layout === "collage") {
    const tilt = [-3, 2.5, -1.5, 3, -2.5, 1.5][index % 6];
    return (
      <motion.article {...enter} whileHover={{ rotate: 0, scale: 1.03, zIndex: 5 }} style={{ rotate: tilt }} className="relative mb-8 break-inside-avoid">
        <div className="absolute -top-3 left-1/2 z-10 h-7 w-24 -translate-x-1/2 rotate-[-4deg] opacity-80" style={{ background: "var(--accent2)" }} />
        <div className="bg-white p-3 pb-5 text-black shadow-[0_18px_40px_rgba(0,0,0,0.35)]">
          <ProductImage product={product} className="aspect-[4/5] w-full" />
          <h3 className="mt-3 text-xl leading-tight" style={display}>
            {product.name}
          </h3>
          <div className="mt-1 text-xs opacity-70">{retailer}</div>
          <p className="mt-2 text-sm" style={{ fontFamily: "var(--f-instrument)", fontSize: "1.05rem" }}>
            {product.connection}
          </p>
          <div className="mt-3 flex items-center justify-between gap-2">
            <span className="rounded-full px-3 py-1 text-sm font-bold" style={{ background: "var(--accent)", color: "var(--bg)" }}>
              {price ?? "See price"}
            </span>
            <BuyLink product={product} className="text-sm font-bold underline decoration-2 underline-offset-4" />
          </div>
        </div>
      </motion.article>
    );
  }

  if (layout === "gallery") {
    return (
      <motion.article {...enter} className="group flex flex-col">
        <div className="flex aspect-[4/5] items-center justify-center p-8 transition-colors" style={{ background: "var(--surface)" }}>
          <ProductImage product={product} className="max-h-full w-full rounded-sm shadow-[0_30px_60px_rgba(0,0,0,0.18)] transition-transform duration-500 group-hover:scale-[1.04]" />
        </div>
        <div className="mt-5 grid grid-cols-[auto_1fr] gap-x-4 border-t pt-4 text-sm" style={{ borderColor: "color-mix(in srgb, var(--ink) 25%, transparent)" }}>
          <span className="font-mono text-xs opacity-60">{String(index + 1).padStart(2, "0")}</span>
          <div>
            <h3 className={`text-2xl leading-tight ${tt}`} style={display}>
              {product.name}
            </h3>
            <div className="mt-1 text-xs uppercase tracking-widest opacity-70">
              {retailer}
              {price ? ` — ${price}` : ""}
            </div>
            <p className="mt-3 italic opacity-90">{product.connection}</p>
            <BuyLink product={product} className="mt-4 inline-block border-b-2 pb-0.5 text-xs font-bold uppercase tracking-widest" style={{ borderColor: "var(--accent)" }} />
          </div>
        </div>
      </motion.article>
    );
  }

  if (layout === "rave") {
    return (
      <motion.article
        {...enter}
        whileHover={{ y: -8, skewY: -1 }}
        className="group relative rounded-3xl p-[3px]"
        style={{ background: "linear-gradient(135deg, var(--accent), var(--accent2))" }}
      >
        <div className="flex h-full flex-col overflow-hidden rounded-[1.35rem]" style={{ background: "var(--surface)" }}>
          <div className="relative">
            <ProductImage product={product} className="aspect-square w-full mix-blend-normal transition group-hover:saturate-150" />
            <span className="absolute left-3 top-3 rounded-full px-3 py-1 font-mono text-[10px] font-bold uppercase" style={{ background: "var(--accent)", color: "var(--bg)" }}>
              {LEVEL_LABEL[product.level]}
            </span>
          </div>
          <div className="flex flex-1 flex-col p-5">
            <h3 className={`text-2xl leading-none ${tt}`} style={display}>
              {product.name}
            </h3>
            <div className="mt-2 font-mono text-[11px] uppercase tracking-widest opacity-75">{retailer}</div>
            <p className="mt-3 flex-1 text-sm opacity-90">{product.connection}</p>
            <div className="mt-5 flex items-center justify-between">
              <span className="text-3xl" style={{ ...display, color: "var(--accent)", textShadow: "0 0 18px var(--accent)" }}>
                {price ?? "—"}
              </span>
              <BuyLink product={product} className="rounded-full px-4 py-2 text-xs font-bold uppercase" style={{ background: "var(--ink)", color: "var(--bg)" }} />
            </div>
          </div>
        </div>
      </motion.article>
    );
  }

  // editorial
  const big = index % 3 === 0;
  return (
    <motion.article {...enter} className={`group grid gap-5 ${big ? "md:col-span-2 md:grid-cols-[1.25fr_1fr]" : ""}`}>
      <div className="relative overflow-hidden">
        <ProductImage product={product} className={`${big ? "aspect-[5/4]" : "aspect-[4/5]"} w-full transition-transform duration-700 group-hover:scale-105`} />
        <span className="absolute left-0 top-0 px-3 py-1 text-sm" style={{ background: "var(--accent)", color: "var(--bg)", fontFamily: "var(--font-d)" }}>
          No. {String(index + 1).padStart(2, "0")}
        </span>
      </div>
      <div className={big ? "flex flex-col justify-center" : ""}>
        <div className="text-xs uppercase tracking-[0.25em] opacity-70">{retailer}</div>
        <h3 className={`mt-2 leading-[0.95] ${big ? "text-5xl" : "text-3xl"} ${tt}`} style={display}>
          {product.name}
        </h3>
        <p className={`mt-4 ${big ? "text-xl" : "text-base"} italic leading-snug`} style={{ fontFamily: "var(--f-fraunces)" }}>
          <span className="mr-1 text-3xl leading-none" style={{ color: "var(--accent)" }}>
            “
          </span>
          {product.connection}
        </p>
        <div className="mt-5 flex items-center gap-4">
          <span className="text-2xl font-bold">{price ?? "Price on site"}</span>
          <BuyLink product={product} className="rounded-full px-5 py-2 text-sm font-bold" style={{ background: "var(--ink)", color: "var(--bg)" }} />
        </div>
      </div>
    </motion.article>
  );
}
