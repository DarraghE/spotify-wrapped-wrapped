# Spotify Wrapped Wrapped

> Turn their playlist into the perfect gift.

**An independent, unofficial project. Not affiliated with, endorsed by, or sponsored by Spotify.**

Spotify Wrapped tells you what someone listens to. This tells you what to give them.

Buying a present for someone is hard when all you really know is their taste in music. Paste a Spotify playlist they love and the app reads the music, works out the world it lives in (the eras, scenes, places, textures and rituals around it), and fills an endless feed with real, in-stock gifts from independent shops. Each one comes with a line on why it fits *their* music, and every link goes straight to the shop.

**Live: [spotify.darraghevanson.com](https://spotify.darraghevanson.com)**

![Results for an 80s synthpop playlist: the playlist cover, the aesthetic headline "Chrome Twilight Romance", its top artists, and the first row of gifts](docs/screenshots/results.jpg)

## The flow

1. **Paste a link.** Playlist, album, artist or song, including `spotify.link` share links. No link? Type a few artists.
2. **We read the music.** The playlist's cover, artists and songs appear instantly; a headline for its aesthetic follows a few seconds later.
3. **Scroll.** Gifts stream in from about 10 seconds. Scroll down and it keeps finding more, with fresh ideas each round, up to 70 gifts. Filter by budget, click any card to buy it on the shop's own site.

That's the whole product: no accounts, no settings, no checkout.

## What makes the gifts good

- **Verified, not invented.** Every gift is a real product page that was checked just now: in stock, priced, with an image. The model never makes up products, it only scores ones we found.
- **Specific to the music.** The model reads every song and artist on the playlist, and each gift's line names the artist, song or scene it comes from.
- **Varied.** At most 2 gifts per idea, 1 per shop per round, 2 of any kind of object per round and 4 across the whole feed (the judge names each product's category), duplicate products across shops are merged, and an idea's second pick is held back so similar things never sit side by side.
- **Giftable.** No music merch, records, headphones, gift cards, spare parts, wholesale lots or downloads; prices between about $8 and $260; shops pricing in major currencies only.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/landing.jpg" alt="Landing page: paste a playlist link"></td>
    <td width="50%"><img src="docs/screenshots/landing-artists.jpg" alt="No link? Typing artists instead"></td>
  </tr>
  <tr>
    <td align="center"><sub>Paste a playlist link</sub></td>
    <td align="center"><sub>No link? Type their artists instead</sub></td>
  </tr>
</table>

![The gift feed: verified products with store, price, and a line tying each one to a specific artist or song](docs/screenshots/feed.jpg)
<p align="center"><sub>The feed: every card is a real, in-stock product with the reason it fits the music</sub></p>

<table>
  <tr>
    <td width="33%"><img src="docs/screenshots/mobile-landing.jpg" alt="Landing page on a phone"></td>
    <td width="33%"><img src="docs/screenshots/mobile-results.jpg" alt="Results header on a phone"></td>
    <td width="33%"><img src="docs/screenshots/mobile-feed.jpg" alt="Gift feed on a phone"></td>
  </tr>
  <tr>
    <td align="center"><sub>Phone: landing</sub></td>
    <td align="center"><sub>Phone: reading the playlist</sub></td>
    <td align="center"><sub>Phone: the feed</sub></td>
  </tr>
</table>

## How it works

```
POST /api/gifts {input}             → NDJSON stream
  1. Spotify       public embed page → name, cover colour, every track + artist (no login, no Web API)
  2. OpenAI ×2     in parallel:  fast model → 10 quick ideas (searching starts in ~3s)
                                 main model → aesthetic headline + 20 considered ideas
     Context.dev   web.answers (background) → the artists' visual world, used for later rounds
  3. per idea      Context.dev web.search "<idea> inurl:products"
                   → fast model scores the results from title + snippet (only good ones go on)
                   → verify the best on the shop's own page:
                       Shopify product JSON (free, ~100ms) or Context.dev web.scrape (formats.product)
                   → stream each verified gift the moment it's confirmed

POST /api/gifts {more: context}     → another round of 24 fresh ideas (stateless: the browser sends
                                      back what's been seen so nothing repeats)
```

| File | |
| --- | --- |
| `src/lib/spotify.ts` | Parses any Spotify link and reads the public embed page |
| `src/lib/llm.ts` | OpenAI Structured Outputs: quick ideas, the reading, more ideas, the judge |
| `src/lib/contextdev.ts` | Context.dev search, background research, product scraping |
| `src/lib/shopify.ts` | Free verification via Shopify's product JSON; backs off on 429 |
| `src/lib/pipeline.ts` | The hunt: search → judge → verify → stream, with variety rules |
| `src/components/Landing.tsx` | Full-screen landing |
| `src/components/Results.tsx`, `GiftGrid.tsx` | Results header, infinite masonry feed, budget filter |

Search results are judged before anything is verified, so only promising pages get scraped (about half the scraping of verify-then-judge).

## Quick start

```bash
npm install
cp .env.example .env.local   # add CONTEXT_DEV_API_KEY and OPENAI_API_KEY
npm run dev                  # http://localhost:3000
```

| Variable | | Default |
| --- | --- | --- |
| `CONTEXT_DEV_API_KEY` | required | |
| `OPENAI_API_KEY` | required | |
| `OPENAI_MODEL` | reads the music, writes ideas (low reasoning) | `gpt-6.1-terra` |
| `OPENAI_FAST_MODEL` | quick ideas + judging (no reasoning) | `gpt-5.4-mini` |
| `CONTEXT_DEV_CONCURRENCY` | parallel Context.dev calls | `20` |
| `SCRAPE_BUDGET` | max pages scraped per round | `120` |
| `DEBUG_PIPELINE` | log call timings and the funnel | off |

### Deploy

Live at **https://spotify.darraghevanson.com** (Vercel Hobby, project `spotify-wrapped-wrapped`; DNS is a CNAME in Cloudflare). The API keys live in the Vercel project's environment variables. To ship a change:

```bash
npx vercel deploy --prod      # on Windows PowerShell: npx.cmd vercel deploy --prod
```

**Spend limits** (per visitor, in memory, best effort): 10 new searches and 30 "more" rounds per hour, and 4 rounds per playlist, with at most 70 gifts per playlist (`MAX_GIFTS` in `src/lib/types.ts`). Tune with `SEARCHES_PER_HOUR`, `MORE_ROUNDS_PER_HOUR` and `MORE_ROUNDS_PER_SEARCH`.

**Model costs are capped in code:** only `gpt-6.1-terra`, `gpt-5.4-mini`, `gpt-5.4-nano` and `gpt-6-luna` can be used, reasoning never goes above "low", and each call is limited to 6,000 output tokens. Pricier models set in the environment are ignored.

**Cost per round:** roughly 25–30 searches and 30–60 product scrapes, so about 120–180 Context.dev credits, plus a handful of small OpenAI calls. Responses are cached in memory, so repeating a playlist is fast and cheap.

## Notes

- The main model sees every song (title and artists) and every artist weighted by how often they appear. Spotify's embed page lists at most 100 tracks, so longer playlists are read from their first 100.
- Reading playlists uses Spotify's public embed page (what the official embed player loads), not the Web API, so it works for any public playlist without login. Spotify's Developer Terms restrict feeding Spotify content into AI models; the app sends artist names and song titles to OpenAI to generate ideas. Review that against your intended use before launching publicly.
- `public/logo.webp` is our own illustration, but it spells out "Spotify Wrapped" and uses a Spotify-style sound-wave mark. Swap it before any public or commercial use.
- Prices and stock come from each shop's page at the moment of discovery and can change. We earn no commission.
