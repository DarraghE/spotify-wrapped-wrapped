import "server-only";

/**
 * Keeps one visitor from spending all the API credits. In-memory and per
 * server instance, so it's a best-effort guard rather than an exact quota.
 */

export const LIMITS = {
  /** New playlists (or artist lists) per visitor per hour. */
  searchesPerHour: Number(process.env.SEARCHES_PER_HOUR ?? 10),
  /** "Find more" rounds per visitor per hour, across all their searches. */
  moreRoundsPerHour: Number(process.env.MORE_ROUNDS_PER_HOUR ?? 30),
  /** Extra rounds allowed per playlist after the first (so 1 + this in total). */
  moreRoundsPerSearch: Number(process.env.MORE_ROUNDS_PER_SEARCH ?? 3),
};

const HOUR = 3600_000;
const hits = new Map<string, number[]>();

export function clientKey(req: Request) {
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || req.headers.get("x-real-ip") || req.headers.get("cf-connecting-ip") || "local";
}

/** Records a hit and returns how many minutes until the visitor can try again, or 0 if allowed. */
export function take(key: string, limit: number): number {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < HOUR);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return Math.max(1, Math.ceil((recent[0] + HOUR - now) / 60_000));
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 20_000) hits.delete(hits.keys().next().value!);
  return 0;
}
