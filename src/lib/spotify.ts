import "server-only";
import type { Source } from "./types";
import { cached } from "./util";

/**
 * Reads a Spotify link through Spotify's public embed page, the same page the
 * official embed player loads. No login, no Web API: it works for any public
 * playlist, album, artist or track, including Spotify's own editorial lists.
 */

export type SpotifyKind = "playlist" | "album" | "artist" | "track";

export function parseSpotifyLink(raw: string): { kind: SpotifyKind; id: string } | null {
  const s = raw.trim();
  const uri = s.match(/spotify:(playlist|album|artist|track):([A-Za-z0-9]{16,32})/i);
  if (uri) return { kind: uri[1].toLowerCase() as SpotifyKind, id: uri[2] };
  const m = s.match(/open\.spotify\.com\/(?:intl-[a-z]{2}(?:-[a-z]{2})?\/)?(?:embed\/)?(?:user\/[^/]+\/)?(playlist|album|artist|track)\/([A-Za-z0-9]{16,32})/i);
  return m ? { kind: m[1].toLowerCase() as SpotifyKind, id: m[2] } : null;
}

export function isShortLink(raw: string) {
  return /^(https?:\/\/)?(spotify\.link|spoti\.fi)\/\S+/i.test(raw.trim());
}

/** spotify.link / spoti.fi share links redirect (sometimes via an HTML page) to open.spotify.com. */
async function expandShortLink(raw: string): Promise<string | null> {
  const url = /^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`;
  try {
    const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(8000) });
    if (parseSpotifyLink(res.url)) return res.url;
    const html = await res.text();
    const found = html.match(/https?:\/\/open\.spotify\.com\/[^"'\s<>]+/);
    return found ? found[0] : null;
  } catch {
    return null;
  }
}

interface EmbedTrack {
  title?: string;
  subtitle?: string;
  artists?: { name?: string }[];
}

interface EmbedEntity {
  name?: string;
  title?: string;
  subtitle?: string;
  authors?: { name?: string }[];
  artists?: { name?: string }[];
  coverArt?: { sources?: { url?: string; width?: number | null }[] };
  visualIdentity?: {
    backgroundBase?: { red: number; green: number; blue: number };
    image?: { url?: string; maxWidth?: number }[];
  };
  trackList?: EmbedTrack[];
}

const clean = (s: string) => s.replace(/[ \s]+/g, " ").trim();

/** "Tyler, The Creator, Kali Uchis" -> ["Tyler, The Creator", "Kali Uchis"] */
export function splitArtists(subtitle: string): string[] {
  const parts = subtitle.split(/\s*,\s*/).map(clean).filter(Boolean);
  const out: string[] = [];
  for (const p of parts) {
    const prev = out[out.length - 1];
    if (prev && /^the\s/i.test(p) && !/\s/.test(prev)) out[out.length - 1] = `${prev}, ${p}`;
    else out.push(p);
  }
  return out;
}

const hex = (c: { red: number; green: number; blue: number }) =>
  "#" + [c.red, c.green, c.blue].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0")).join("");

export class SourceError extends Error {}

export async function readSpotify(raw: string): Promise<Source> {
  let link = parseSpotifyLink(raw);
  if (!link && isShortLink(raw)) {
    const expanded = await expandShortLink(raw);
    link = expanded ? parseSpotifyLink(expanded) : null;
  }
  if (!link) throw new SourceError("That doesn't look like a Spotify link. Copy it from Share → Copy link.");
  const { kind, id } = link;

  const entity = await cached(`embed:${kind}:${id}`, 10 * 60_000, async () => {
    const res = await fetch(`https://open.spotify.com/embed/${kind}/${id}`, {
      headers: { "accept-language": "en" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new SourceError(`Spotify didn't return that ${kind} (${res.status}).`);
    const html = await res.text();
    const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    if (!m) throw new SourceError("Couldn't read that Spotify page. Try again in a moment.");
    const data = JSON.parse(m[1]);
    const e = data?.props?.pageProps?.state?.data?.entity as EmbedEntity | undefined;
    if (!e) throw new SourceError(`We couldn't find that ${kind}. Is it public?`);
    return e;
  });

  const list: EmbedTrack[] = entity.trackList ?? (kind === "track" ? [{ title: entity.name ?? entity.title, artists: entity.artists }] : []);
  const counts = new Map<string, { name: string; count: number }>();
  const lines: string[] = [];
  for (const t of list) {
    const names = t.artists?.length ? t.artists.map((a) => clean(a.name ?? "")).filter(Boolean) : splitArtists(t.subtitle ?? "");
    names.forEach((n, i) => {
      const k = n.toLowerCase();
      const entry = counts.get(k) ?? { name: n, count: 0 };
      entry.count += i === 0 ? 1 : 0.5; // featured artists count for less
      counts.set(k, entry);
    });
    if (t.title) lines.push(`${clean(t.title)} — ${names.join(", ")}`);
  }
  if (!lines.length) throw new SourceError(`That ${kind} looks empty.`);

  // Every artist and every track goes to the model (Spotify's embed lists up to 100 tracks).
  const artists = [...counts.values()].sort((a, b) => b.count - a.count).slice(0, 80);
  const tracks = lines.slice(0, 100);

  const covers = [...(entity.visualIdentity?.image ?? [])].sort((a, b) => (b.maxWidth ?? 0) - (a.maxWidth ?? 0));
  const cover = covers.find((c) => (c.maxWidth ?? 0) <= 640)?.url ?? covers[0]?.url ?? entity.coverArt?.sources?.[0]?.url ?? null;
  const bylineByKind: Record<SpotifyKind, string> = {
    playlist: entity.authors?.map((a) => a.name).filter(Boolean).join(", ") || clean(entity.subtitle ?? ""),
    album: entity.artists?.map((a) => a.name).join(", ") || clean(entity.subtitle ?? ""),
    artist: "Top tracks",
    track: entity.artists?.map((a) => a.name).join(", ") ?? "",
  };

  return {
    kind,
    id,
    name: clean(entity.name ?? entity.title ?? "Untitled"),
    byline: bylineByKind[kind] ?? "",
    cover,
    color: entity.visualIdentity?.backgroundBase ? hex(entity.visualIdentity.backgroundBase) : null,
    trackCount: list.length,
    artists,
    tracks,
    url: `https://open.spotify.com/${kind}/${id}`,
  };
}

/** No link? A comma or newline separated list of artists works too. */
export function sourceFromText(text: string): Source {
  const names = text
    .split(/\n|,|;|\s+&\s+|\s+and\s+/i)
    .map(clean)
    .filter((n) => n.length > 0 && n.length < 80);
  const uniq = [...new Map(names.map((n) => [n.toLowerCase(), n])).values()].slice(0, 20);
  if (!uniq.length) throw new SourceError("Paste a Spotify link, or type a few artists they love.");
  return {
    kind: "text",
    id: uniq.join("|").toLowerCase(),
    name: uniq.length > 3 ? `${uniq.slice(0, 3).join(", ")} & more` : uniq.join(", "),
    byline: "",
    cover: null,
    color: null,
    trackCount: 0,
    artists: uniq.map((name) => ({ name, count: 1 })),
    tracks: [],
    url: null,
  };
}
