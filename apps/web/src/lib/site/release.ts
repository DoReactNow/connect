import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { DESKTOP_UPDATES_PATH, SITE_URL } from "./config";
import { parseLatestYml, type DesktopRelease } from "./latest-yml";

export type ReleaseLink = DesktopRelease & { href: string };

/**
 * The newest Windows installer, from latest.yml in the desktop update feed.
 * 1. The server's own folder (DESKTOP_UPDATES_DIR, the one /desktop/updates serves): no network hop.
 * 2. Otherwise the public feed on app.jdconnect.in (e.g. local development).
 * The page that calls this is cached for 5 minutes. null when neither answers: the page then links to the feed.
 */
export async function latestWindowsRelease(): Promise<ReleaseLink | null> {
  const dir = process.env.DESKTOP_UPDATES_DIR || /* turbopackIgnore: true */ "/data/desktop-updates";
  try {
    const text = await fs.readFile(path.join(/* turbopackIgnore: true */ dir, "latest.yml"), "utf8");
    const r = parseLatestYml(text);
    if (r) return { ...r, href: `${DESKTOP_UPDATES_PATH}/${encodeURIComponent(r.file)}` };
  } catch {}
  try {
    const base = `${SITE_URL}${DESKTOP_UPDATES_PATH}`;
    const res = await fetch(`${base}/latest.yml`, { next: { revalidate: 300 }, signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const r = parseLatestYml(await res.text());
    return r ? { ...r, href: `${base}/${encodeURIComponent(r.file)}` } : null;
  } catch {
    return null;
  }
}
