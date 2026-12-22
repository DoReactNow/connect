import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { DESKTOP_UPDATES_PATH } from "./config";
import { APP_ORIGIN } from "./hosts";
import { parseLatestMacYml, parseLatestYml, type DesktopRelease, type MacRelease } from "./latest-yml";

export type ReleaseLink = DesktopRelease & { href: string };

/** A feed file (latest.yml / latest-mac.yml), parsed, plus the folder its downloads live in. */
async function readFeed<T>(name: string, parse: (text: string) => T | null): Promise<{ r: T; base: string } | null> {
  const dir = process.env.DESKTOP_UPDATES_DIR || /* turbopackIgnore: true */ "/data/desktop-updates";
  try {
    const r = parse(await fs.readFile(path.join(/* turbopackIgnore: true */ dir, name), "utf8"));
    if (r) return { r, base: DESKTOP_UPDATES_PATH };
  } catch {}
  try {
    const base = `${APP_ORIGIN}${DESKTOP_UPDATES_PATH}`;
    const res = await fetch(`${base}/${name}`, { next: { revalidate: 300 }, signal: AbortSignal.timeout(4000) });
    const r = res.ok ? parse(await res.text()) : null;
    return r ? { r, base } : null;
  } catch {
    return null;
  }
}

/** The newest Mac downloads (latest-mac.yml), signed and notarised (docs/MAC_APP.md). null = not published yet. */
export async function latestMacRelease(): Promise<(MacRelease & { arm64Href: string; x64Href: string }) | null> {
  const f = await readFeed("latest-mac.yml", parseLatestMacYml);
  return f && { ...f.r, arm64Href: `${f.base}/${encodeURIComponent(f.r.arm64.file)}`, x64Href: `${f.base}/${encodeURIComponent(f.r.x64.file)}` };
}

/**
 * The newest Windows installer, from latest.yml in the desktop update feed.
 * 1. The server's own folder (DESKTOP_UPDATES_DIR, the one /desktop/updates serves): no network hop.
 * 2. Otherwise the public feed on app.jdconnect.in (e.g. local development).
 * The page that calls this is cached for 5 minutes. null when neither answers: the page then links to the feed.
 */
export async function latestWindowsRelease(): Promise<ReleaseLink | null> {
  const f = await readFeed("latest.yml", parseLatestYml);
  return f && { ...f.r, href: `${f.base}/${encodeURIComponent(f.r.file)}` };
}
