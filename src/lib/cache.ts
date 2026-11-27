import "server-only";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * Tiny response cache so repeated demo runs are fast and don't burn credits.
 * Memory always; disk too (.cache/context-dev) when CONTEXT_DEV_DISK_CACHE=1,
 * which is handy for warming a demo machine. This is a cache of real API responses, never a source of
 * fabricated data: a miss always goes to the live API.
 */
const memory = new Map<string, { at: number; value: unknown }>();
const TTL_MS = 1000 * 60 * 60 * 12;

function keyFor(namespace: string, payload: unknown) {
  return namespace + "-" + createHash("sha256").update(JSON.stringify(payload)).digest("hex").slice(0, 32);
}

function diskDir() {
  return process.env.CONTEXT_DEV_DISK_CACHE === "1" ? path.join(process.cwd(), ".cache", "context-dev") : null;
}

export async function cached<T>(namespace: string, payload: unknown, fn: () => Promise<T>): Promise<{ value: T; hit: boolean }> {
  const key = keyFor(namespace, payload);
  const mem = memory.get(key);
  if (mem && Date.now() - mem.at < TTL_MS) return { value: mem.value as T, hit: true };

  const dir = diskDir();
  if (dir) {
    try {
      const raw = await fs.readFile(path.join(dir, key + ".json"), "utf8");
      const parsed = JSON.parse(raw) as { at: number; value: T };
      if (Date.now() - parsed.at < TTL_MS * 14) {
        memory.set(key, parsed);
        return { value: parsed.value, hit: true };
      }
    } catch {
      /* miss */
    }
  }

  const value = await fn();
  const entry = { at: Date.now(), value };
  memory.set(key, entry);
  if (memory.size > 2000) {
    const first = memory.keys().next().value;
    if (first) memory.delete(first);
  }
  if (dir) {
    try {
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(path.join(dir, key + ".json"), JSON.stringify(entry));
    } catch {
      /* best effort */
    }
  }
  return { value, hit: false };
}
