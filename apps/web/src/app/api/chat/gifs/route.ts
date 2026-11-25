import { apiAuth } from "@/lib/access";
import { gifsConfigured, searchGifs } from "@/lib/gifs";
import { rateLimit, tooMany } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** GIF search for the message box: ?q= (trending when empty). 404 when GIPHY_API_KEY isn't set (the button is hidden). */
export async function GET(req: Request) {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  if (!gifsConfigured()) return Response.json({ error: "GIFs aren't set up" }, { status: 404 });
  const rl = await rateLimit(`gifs:${a.s.user.id}`, 60, 60);
  if (!rl.ok) return tooMany(rl.retryAfter);
  const q = (new URL(req.url).searchParams.get("q") ?? "").slice(0, 50);
  try {
    return Response.json({ gifs: await searchGifs(q) }, { headers: { "cache-control": "private, max-age=60" } });
  } catch (err) {
    console.error(JSON.stringify({ level: "error", service: "web", message: "gif search failed", error: err instanceof Error ? err.message : String(err) }));
    return Response.json({ error: "Couldn't load GIFs — try again" }, { status: 502 });
  }
}
