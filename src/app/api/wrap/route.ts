import { runWrap } from "@/lib/pipeline";
import { missingKeys, ndjsonResponse, WrapInputZ } from "@/lib/stream";

export const maxDuration = 300;

export async function POST(req: Request) {
  const keys = missingKeys();
  if (keys) return Response.json({ error: keys }, { status: 500 });

  const body = await req.json().catch(() => null);
  const parsed = WrapInputZ.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Add an artist, a song, or describe their taste to wrap." }, { status: 400 });
  }
  return ndjsonResponse((emit) => runWrap(parsed.data, emit));
}
