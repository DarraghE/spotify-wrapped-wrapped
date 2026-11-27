import { z } from "zod";
import { runMore } from "@/lib/pipeline";
import { missingKeys, ndjsonResponse, WrapInputZ } from "@/lib/stream";
import { LEVELS, type GiftDNA } from "@/lib/types";

export const maxDuration = 300;

const MoreZ = z.object({
  input: WrapInputZ,
  level: z.enum(LEVELS),
  // The DNA the client already received from /api/wrap; only text fields are
  // used to steer new searches.
  dna: z.object({
    aestheticName: z.string().max(120),
    tagline: z.string().max(300),
    genres: z.array(z.string().max(80)).max(12),
    eras: z.array(z.string().max(80)).max(12),
    movements: z.array(z.string().max(120)).max(12),
    touchstones: z.array(z.string().max(120)).max(16),
    strands: z
      .array(z.object({ label: z.string().max(60), values: z.array(z.string().max(80)).max(8), weight: z.number() }))
      .max(8),
  }),
  existing: z.object({
    urls: z.array(z.string().max(2000)).max(80),
    queries: z.array(z.string().max(200)).max(60),
    sections: z.array(z.object({ id: z.string().max(60), title: z.string().max(80), blurb: z.string().max(300) })).max(12),
  }),
});

export async function POST(req: Request) {
  const keys = missingKeys();
  if (keys) return Response.json({ error: keys }, { status: 500 });

  const parsed = MoreZ.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid request" }, { status: 400 });
  const { input, level, dna, existing } = parsed.data;
  return ndjsonResponse((emit) => runMore(input, dna as GiftDNA, level, existing, emit));
}
