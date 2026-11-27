/** Client-safe input helpers. No Spotify data is fetched or sent to any AI model. */
import type { WrapInput } from "./types";

export interface SpotifyLink {
  kind: "playlist" | "album" | "artist" | "track";
  id: string;
}

export function parseSpotifyLink(raw: string): SpotifyLink | null {
  const s = raw.trim();
  const uri = s.match(/^spotify:(playlist|album|artist|track):([A-Za-z0-9]{10,40})$/);
  if (uri) return { kind: uri[1] as SpotifyLink["kind"], id: uri[2] };
  const m = s.match(/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?(playlist|album|artist|track)\/([A-Za-z0-9]{10,40})/i);
  return m ? { kind: m[1].toLowerCase() as SpotifyLink["kind"], id: m[2] } : null;
}

/**
 * Parses free text the user typed or pasted: "Artist", "Artist - Song",
 * "Song by Artist", or a quoted "Song" on its own, comma or newline separated.
 */
export function parseTasteText(text: string): { artists: string[]; tracks: string[] } {
  const artists: string[] = [];
  const tracks: string[] = [];
  const parts = text
    .split(/\n|,(?![^()]*\))/)
    .map((p) => p.trim())
    .filter(Boolean);
  for (const part of parts) {
    const dash = part.split(/\s+[–—-]\s+/);
    const by = part.match(/^(.+?)\s+by\s+(.+)$/i);
    const quoted = part.match(/^["“'‘](.+)["”'’]$/);
    if (quoted) {
      tracks.push(quoted[1].trim());
    } else if (dash.length >= 2) {
      artists.push(dash[0].trim());
      tracks.push(dash.slice(1).join(" - ").trim());
    } else if (by) {
      tracks.push(by[1].trim());
      artists.push(by[2].trim());
    } else {
      artists.push(part);
    }
  }
  const uniq = (xs: string[]) => {
    const seen = new Set<string>();
    return xs.filter((x) => {
      const k = x.toLowerCase();
      if (!x || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  };
  return { artists: uniq(artists).slice(0, 20), tracks: uniq(tracks).slice(0, 30) };
}

/** A few words that describe what was wrapped: artists, else songs, else the taste description. */
export function tasteLabels(input: Pick<WrapInput, "artists" | "tracks" | "vibe">): string[] {
  if (input.artists.length) return input.artists;
  if (input.tracks.length) return input.tracks;
  return (input.vibe ?? "")
    .split(/,|\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 6);
}
