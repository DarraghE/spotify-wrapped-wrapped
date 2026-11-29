import "server-only";

/** Tiny in-memory TTL cache. Concurrent callers for the same key share one promise. */
const store = new Map<string, { at: number; ttl: number; value: Promise<unknown> }>();

export function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.value as Promise<T>;
  const value = fn();
  store.set(key, { at: Date.now(), ttl: ttlMs, value });
  value.catch(() => store.delete(key));
  if (store.size > 5000) {
    const oldest = store.keys().next().value;
    if (oldest) store.delete(oldest);
  }
  return value;
}

/** Limits how many async jobs run at once. */
export function limiter(max: number) {
  let active = 0;
  const queue: (() => void)[] = [];
  const next = () => {
    if (active >= max) return;
    const job = queue.shift();
    if (job) job();
  };
  return function run<T>(fn: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      queue.push(() => {
        active++;
        fn()
          .then(resolve, reject)
          .finally(() => {
            active--;
            next();
          });
      });
      next();
    });
  };
}

export function domainOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

/** host + path, lowercased, without query or trailing slash. Identifies a product page. */
export function urlKey(url: string) {
  try {
    const u = new URL(url);
    let path = u.pathname.replace(/\/+$/, "").toLowerCase();
    // Shopify serves the same product under /collections/x/products/y and /products/y.
    const m = path.match(/\/products\/[^/]+$/);
    if (m) path = m[0];
    return u.hostname.replace(/^www\./, "").toLowerCase() + path;
  } catch {
    return url.toLowerCase();
  }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
