// Shared between the server pipeline and the browser.

/** Most gifts shown for one playlist, across every round. */
export const MAX_GIFTS = 70;

/** What we read from the Spotify link (public embed data). */
export interface Source {
  kind: "playlist" | "album" | "artist" | "track" | "text";
  id: string;
  name: string;
  /** Playlist owner, album artist, etc. */
  byline: string;
  cover: string | null;
  /** Spotify's own background colour for this cover, as #rrggbb. */
  color: string | null;
  trackCount: number;
  /** Artists ordered by how often they appear. */
  artists: { name: string; count: number }[];
  /** A spread sample of "title — artist" lines. */
  tracks: string[];
  url: string | null;
}

/** The model's reading of the music: the headline of the results page. */
export interface Reading {
  title: string;
  summary: string;
  tags: string[];
}

/** One idea for what to look for, and why it fits the music. */
export interface Thread {
  query: string;
  why: string;
  anchor: string;
}

export interface Gift {
  id: string;
  url: string;
  store: string;
  domain: string;
  title: string;
  price: number | null;
  /** True when variants have different prices ("from"). */
  priceFrom: boolean;
  currency: string | null;
  image: string;
  image2: string | null;
  /** width / height of the main image. */
  aspect: number;
  why: string;
  anchor: string;
  query: string;
}

/** Everything the browser sends back so the server can find more, statelessly. */
export interface MoreContext {
  source: Source;
  reading: Reading;
  notes: string | null;
  usedQueries: string[];
  seen: string[];
  /** Kinds of object already shown, so the feed stays varied. */
  kinds: string[];
  /** Gifts already shown for this playlist, so the server can stop at MAX_GIFTS. */
  shown: number;
  round: number;
}

export type StreamEvent =
  | { type: "source"; source: Source }
  | { type: "reading"; reading: Reading }
  | { type: "notes"; notes: string }
  | { type: "status"; text: string }
  | { type: "gifts"; gifts: Gift[] }
  | { type: "done"; usedQueries: string[]; seen: string[]; kinds: string[]; found: number; ms: number }
  | { type: "error"; message: string };
