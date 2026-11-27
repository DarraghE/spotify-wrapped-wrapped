import "server-only";
import { z } from "zod";
import { CURRENCIES, type StreamEvent } from "./types";

export const WrapInputZ = z
  .object({
    artists: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
    tracks: z.array(z.string().trim().min(1).max(120)).max(30).default([]),
    vibe: z.string().trim().max(300).optional(),
    recipientName: z.string().trim().max(40).optional(),
    budget: z.number().positive().max(100000).optional(),
    currency: z.enum(CURRENCIES).default("GBP"),
    creativity: z.number().min(0).max(100).default(40),
  })
  .refine((i) => i.artists.length > 0 || i.tracks.length > 0 || Boolean(i.vibe), {
    message: "Add an artist, a song, or describe their taste.",
  });

/** Streams pipeline events to the browser as newline-delimited JSON. */
export function ndjsonResponse(run: (emit: (e: StreamEvent) => void) => Promise<void>) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const emit = (e: StreamEvent) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
        } catch {
          open = false;
        }
      };
      // Keep proxies from closing an idle connection during long steps.
      const ping = setInterval(() => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode("\n"));
        } catch {
          open = false;
        }
      }, 10_000);
      try {
        await run(emit);
      } catch (err) {
        emit({ type: "error", message: err instanceof Error ? err.message : "Something went wrong" });
      } finally {
        clearInterval(ping);
        open = false;
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}

export function missingKeys(): string | null {
  const missing = ["CONTEXT_DEV_API_KEY", "OPENAI_API_KEY"].filter((k) => !process.env[k]);
  return missing.length ? `Missing ${missing.join(" and ")}. Copy .env.example to .env.local and add your keys.` : null;
}
