# Spotify Wrapped Wrapped

> You know what they listen to. Now know what to get them.

**An independent, unofficial hackathon project. It is not affiliated with, endorsed by, or sponsored by Spotify.**

Spotify Wrapped tells you what someone listened to. Spotify Wrapped Wrapped tells you what to wrap for them. Give it someone's musical taste and it:

1. **Researches the music** with Context.dev Answers: genres, eras, influences, movements, visual aesthetics, imagery and places, with source URLs.
2. **Decodes their Gift DNA** with an OpenAI model using Structured Outputs. This is an aesthetic reading (materials, textures, eras, places, rituals, colours) plus a full shop theme: layout, fonts, palette and shapes.
3. **Discovers products live** with Context.dev Search. It runs 8 concurrent product searches, mixed by the creativity slider from *familiar* to *unhinged*.
4. **Verifies every product** by scraping its real page with Context.dev Scrape (`formats.product`). Name, images, price, currency and availability all come from the retailer's page. Anything that isn't a real product page, is out of stock, is artist merch, or is over budget gets rejected, and you can watch that happen.
5. **Curates a personalised shop.** The model may only reference verified product IDs, so it cannot invent products, prices, images or links. It writes the connection between each object and the music.
6. **Reveals it all** in an animated, Wrapped-style story, then a gift box you tap open. Each shop gets its own visual identity: *editorial*, *brutalist*, *collage*, *gallery* or *rave* layouts, 8 display fonts, and a palette generated from the music.

Moving the **creativity slider** in the shop re-filters the products. If there aren't enough at the new level, it runs new live Context.dev searches for that level.

## Spotify data: what we do and don't do

We checked Spotify's current platform rules before building:

- Spotify's [Developer Policy](https://developer.spotify.com/policy) prohibits using Spotify content "to train a machine learning or AI model or otherwise ingest Spotify Content into a machine learning or AI model".
- Since the [February 2026 Web API changes](https://developer.spotify.com/documentation/web-api/tutorials/february-2026-migration-guide), Development Mode apps can only read the items of playlists the signed-in user owns or collaborates on. Someone else's playlist only returns metadata.

So **the app never calls the Spotify Web API and never sends Spotify data to an AI model.** When you paste a playlist link, it renders Spotify's official embed player so you can look through the playlist, and you type in the artists or songs you see, or just describe the vibe ("90s shoegaze, rainy-day jazz"). No artist name is required: a song or a description is enough, and the research step finds representative artists itself. This manual input is the main path, not a fallback.

## Quick start

```bash
npm install
cp .env.example .env.local   # add CONTEXT_DEV_API_KEY and OPENAI_API_KEY
npm run dev                  # http://localhost:3000
```

Production:

```bash
npm run build && npm start
```

### Environment

| Variable | Required | Notes |
| --- | --- | --- |
| `CONTEXT_DEV_API_KEY` | yes | [context.dev](https://context.dev/dashboard) |
| `OPENAI_API_KEY` | yes | [platform.openai.com](https://platform.openai.com/api-keys) |
| `OPENAI_MODEL` | no | Default `gpt-6.2-sol` |
| `OPENAI_REASONING_EFFORT` | no | `low` (default), `medium` or `high` |
| `CONTEXT_DEV_MAX_CONCURRENCY` | no | Default 5; match your plan |
| `MAX_PRODUCT_PAGES` | no | Product pages verified per wrap (default 26) |
| `CONTEXT_DEV_DISK_CACHE` | no | `1` caches real API responses in `.cache/` |

## Speed: instant picks + parallel research

- **Instant picks.** `data/catalog.json` holds products that were scraped and verified with Context.dev ahead of time. When a wrap starts, a rule-based matcher (`src/lib/instant.ts`) turns the artists into a weighted vibe profile, scores every catalog product (vibe cosine similarity plus budget fit) and picks 6 varied ones. This takes a few milliseconds and makes no API calls. Once the Gift DNA arrives, the picks are re-ranked with it, and they're added to the shop as an "Instant picks" section.
- **Parallel research.** Context.dev Answers now runs in the background. The Gift DNA step no longer waits for it, which saves up to ~30 s before searching starts. If research is slow, the "musical universe" slide falls back to the Gift DNA.
- **Rebuild the catalog** with `npm run catalog` (resumable; about 3 credits per product). Use `--per 4`, `--country GB` and `--only cosy,vintage` to tune it.

## Demo tips

- Four **contrasting examples** sit on the landing page: Campfire Cathedral (indie folk), 4AM Warehouse (IDM and electronic), Smoke & Velvet (jazz and neo-soul) and Glitter Overload (hyperpop). They produce very different shops.
- A full wrap takes about 60–100 seconds and roughly 16–32 Context.dev calls (about 30–70 credits). The reveal story is paced by the real pipeline events.
- Responses are cached in memory, so a second run of the same example is near-instant. For a demo, run each example once beforehand with `CONTEXT_DEV_DISK_CACHE=1`. The cache only ever holds real API responses; nothing is fabricated.
- On Context.dev's Free plan (10 requests/minute), a wrap is slower. The SDK retries on `429` and honours `Retry-After`.

## How it works

```
Browser ──POST /api/wrap──▶ Next.js route (Node) ──NDJSON stream──▶ Browser
                              │
                              ├─ Context.dev  POST /v1/web/answers   (fast mode, sourced research)
                              ├─ OpenAI       Responses API + zodTextFormat (Gift DNA, theme, 8 queries)
                              ├─ Context.dev  POST /v1/web/search    × 8 concurrent ("… inurl:products")
                              ├─ Context.dev  POST /v1/web/scrape    × ≤26 (formats.product, buyer's country)
                              └─ OpenAI       Responses API + zodTextFormat (curation, by verified ID only)

POST /api/more  → new queries for one creativity level → search → verify → curate → merge into the shop
```

| Path | What it does |
| --- | --- |
| `src/lib/contextdev.ts` | Context.dev client: research, search, product verification, concurrency limiter, domain filtering |
| `src/lib/llm.ts` | OpenAI Structured Outputs: Gift DNA, query planning, curation, palette contrast safety |
| `src/lib/pipeline.ts` | Orchestration: concurrent searches, candidate ranking, verification, backfill, streaming events |
| `src/components/Reveal.tsx` | Wrapped-style story: universe, aesthetic, Gift DNA, live discovery, gift box |
| `src/components/Shop.tsx`, `ProductCard.tsx` | Themed shop in five layouts, with the creativity slider |

Stack: Next.js 16 (App Router), TypeScript, Tailwind CSS 4, Framer Motion, the `context.dev` SDK, the `openai` SDK and Zod.

No accounts, payments or database. All purchases happen on the original retailers' sites, and we earn no commission.

## Honesty notes

- Products, images and prices come from the retailer pages that Context.dev scraped at discovery time. Prices can change, so check the retailer before buying.
- Gift DNA is a playful aesthetic interpretation of music. It isn't a claim about anyone's personality.
- Spotify and Spotify Wrapped are trademarks of Spotify AB. The landing-page logo (`public/logo.webp`) is our own illustration, not an official Spotify asset, but it does spell out "Spotify Wrapped" and uses a sound-wave mark in the style of Spotify's logo. Swap it out before any use beyond this hackathon.
