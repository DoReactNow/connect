import "server-only";
import { GIPHY_MEDIA_RE } from "@connect/shared";

/** GIF search (composer GIF button) through Giphy. Hidden everywhere when GIPHY_API_KEY isn't set. */
export const gifsConfigured = () => Boolean(process.env.GIPHY_API_KEY?.trim());

/** A Giphy media file URL (what a GIF message's text is): https://media[0-9].giphy.com/media/…/….gif — no query string. */
export const GIPHY_MEDIA = GIPHY_MEDIA_RE;

export type Gif = { id: string; title: string; url: string; preview: string; width: number; height: number };

type GiphyImage = { url?: string; width?: string; height?: string };
type GiphyItem = { id: string; title?: string; images?: Record<string, GiphyImage | undefined> };

const strip = (u?: string) => (u ? u.split("?")[0]! : "");

export async function searchGifs(q: string): Promise<Gif[]> {
  const key = process.env.GIPHY_API_KEY?.trim();
  if (!key) return [];
  const query = q.trim().slice(0, 50);
  const url = new URL(`https://api.giphy.com/v1/gifs/${query ? "search" : "trending"}`);
  url.searchParams.set("api_key", key);
  if (query) url.searchParams.set("q", query);
  url.searchParams.set("limit", "24");
  url.searchParams.set("rating", "pg"); // g and pg only
  url.searchParams.set("bundle", "messaging_non_clips");
  const res = await fetch(url, { signal: AbortSignal.timeout(8000), cache: "no-store" });
  if (!res.ok) throw new Error(`giphy ${res.status}`);
  const json = (await res.json()) as { data?: GiphyItem[] };
  return (json.data ?? [])
    .map((g) => {
      const full = g.images?.downsized ?? g.images?.original;
      const small = g.images?.fixed_width_small ?? g.images?.fixed_width ?? full;
      return { id: g.id, title: (g.title ?? "").slice(0, 100), url: strip(full?.url), preview: strip(small?.url), width: Number(full?.width) || 200, height: Number(full?.height) || 200 };
    })
    .filter((g) => GIPHY_MEDIA.test(g.url) && GIPHY_MEDIA.test(g.preview));
}
