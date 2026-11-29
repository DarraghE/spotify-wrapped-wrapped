import { z } from "zod";
import { continueHunt, startHunt } from "@/lib/pipeline";
import { clientKey, LIMITS, take } from "@/lib/ratelimit";
import { SourceError } from "@/lib/spotify";
import { MAX_GIFTS, type MoreContext, type StreamEvent } from "@/lib/types";

export const maxDuration = 300;

const SourceZ = z.object({
  kind: z.enum(["playlist", "album", "artist", "track", "text"]),
  id: z.string().max(400),
  name: z.string().max(300),
  byline: z.string().max(300),
  cover: z.string().max(600).nullable(),
  color: z.string().max(10).nullable(),
  trackCount: z.number(),
  artists: z.array(z.object({ name: z.string().max(120), count: z.number() })).max(100),
  tracks: z.array(z.string().max(400)).max(120),
  url: z.string().max(300).nullable(),
});

const BodyZ = z.union([
  z.object({ input: z.string().trim().min(2).max(1000) }),
  z.object({
    more: z.object({
      source: SourceZ,
      reading: z.object({ title: z.string().max(120), summary: z.string().max(600), tags: z.array(z.string().max(60)).max(8) }),
      notes: z.string().max(5000).nullable(),
      usedQueries: z.array(z.string().max(120)).max(400),
      seen: z.array(z.string().max(600)).max(4000),
      kinds: z.array(z.string().max(60)).max(1000).default([]),
      shown: z.number().int().min(0).max(10_000).default(0),
      round: z.number().int().min(1).max(50),
    }),
  }),
]);

export async function POST(req: Request) {
  const missing = ["CONTEXT_DEV_API_KEY", "OPENAI_API_KEY"].filter((k) => !process.env[k]);
  if (missing.length) return Response.json({ error: `Server is missing ${missing.join(" and ")}.` }, { status: 500 });

  const parsed = BodyZ.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Paste a Spotify link, or type a few artists." }, { status: 400 });
  const body = parsed.data;

  // Spend limits: a few searches per visitor per hour, and a handful of extra rounds per playlist.
  const who = clientKey(req);
  if ("more" in body && (body.more.round > LIMITS.moreRoundsPerSearch || body.more.shown >= MAX_GIFTS)) {
    return Response.json({ error: "That's all the gifts for this playlist. Try another one!" }, { status: 429 });
  }
  const wait = "input" in body ? take(`s:${who}`, LIMITS.searchesPerHour) : take(`m:${who}`, LIMITS.moreRoundsPerHour);
  if (wait) {
    return Response.json({ error: `You've unwrapped a lot this hour. Try again in ${wait} minute${wait === 1 ? "" : "s"}.` }, { status: 429 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const write = (s: string) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(s));
        } catch {
          open = false;
        }
      };
      const emit = (e: StreamEvent) => write(JSON.stringify(e) + "\n");
      const ping = setInterval(() => write("\n"), 8000);
      req.signal.addEventListener("abort", () => (open = false));
      try {
        if ("input" in body) await startHunt(body.input, emit, req.signal);
        else await continueHunt(body.more as MoreContext, emit, req.signal);
      } catch (err) {
        console.error(err);
        const message =
          err instanceof SourceError ? err.message : err instanceof Error && /OPENAI|CONTEXT_DEV/.test(err.message) ? err.message : "Something went wrong on our side. Please try again.";
        emit({ type: "error", message });
      } finally {
        clearInterval(ping);
        open = false;
        try {
          controller.close();
        } catch {}
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" },
  });
}
