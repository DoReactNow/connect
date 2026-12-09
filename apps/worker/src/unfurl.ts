/** Link previews (title / description / image) fetched safely: public http(s) hosts only, small and quick. */
import { assertPublicUrl } from "@connect/shared/net";

const MAX_BYTES = 512 * 1024;
const TIMEOUT_MS = 5000;

const assertPublic = (url: URL) => assertPublicUrl(url, { ports: ["80", "443"] });

const decode = (s: string) =>
  s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/\s+/g, " ").trim();

function meta(html: string, keys: string[]) {
  for (const k of keys) {
    const re = new RegExp(`<meta[^>]+(?:property|name)=["']${k}["'][^>]*>`, "i");
    const tag = html.match(re)?.[0];
    const content = tag?.match(/content=["']([^"']*)["']/i)?.[1];
    if (content) return decode(content);
  }
  return null;
}

export async function fetchPreview(raw: string) {
  let url = new URL(raw);
  let res: Response | null = null;
  for (let hop = 0; hop < 4; hop++) {
    await assertPublic(url);
    res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS), headers: { "user-agent": "ConnectBot/1.0 (link preview)", accept: "text/html" } });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = new URL(res.headers.get("location")!, url);
      continue;
    }
    break;
  }
  if (!res?.ok || !(res.headers.get("content-type") ?? "").includes("text/html")) return null;
  const reader = res.body?.getReader();
  if (!reader) return null;
  let html = "";
  let size = 0;
  const dec = new TextDecoder();
  while (size < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    html += dec.decode(value, { stream: true });
    if (/<\/head>/i.test(html)) break;
  }
  void reader.cancel().catch(() => {});
  const title = meta(html, ["og:title", "twitter:title"]) ?? (html.match(/<title[^>]*>([^<]{1,300})<\/title>/i)?.[1] ? decode(html.match(/<title[^>]*>([^<]{1,300})<\/title>/i)![1]!) : null);
  const description = meta(html, ["og:description", "twitter:description", "description"]);
  let image = meta(html, ["og:image", "twitter:image"]);
  if (image) {
    try {
      const u = new URL(image, url);
      image = u.protocol === "https:" ? u.toString() : null;
    } catch {
      image = null;
    }
  }
  if (!title && !description) return null;
  return {
    url: raw,
    site: meta(html, ["og:site_name"]) ?? url.hostname.replace(/^www\./, ""),
    title: title?.slice(0, 200) ?? null,
    description: description?.slice(0, 300) ?? null,
    image: image?.slice(0, 1000) ?? null,
  };
}
