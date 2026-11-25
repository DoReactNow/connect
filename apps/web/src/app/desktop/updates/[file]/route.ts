import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";

export const dynamic = "force-dynamic";

/**
 * Desktop auto-update feed (apps/desktop/electron-builder.yml → publish.url = https://app.jdconnect.in/desktop/updates).
 * The "Desktop app" GitHub workflow copies each new build's files into DESKTOP_UPDATES_DIR on the server
 * (/opt/connect-app/desktop-updates, mounted read-only into the web container). Public on purpose: the desktop
 * app checks before anyone signs in. Only plain file names from that one folder are served.
 */
const DIR: string = process.env.DESKTOP_UPDATES_DIR || /* turbopackIgnore: true */ "/data/desktop-updates";
const TYPES: Record<string, string> = {
  ".yml": "text/yaml; charset=utf-8",
  ".exe": "application/octet-stream",
  ".blockmap": "application/octet-stream",
  ".zip": "application/zip",
  ".dmg": "application/x-apple-diskimage",
  ".deb": "application/vnd.debian.binary-package",
};

export async function GET(_req: Request, ctx: { params: Promise<{ file: string }> }) {
  const { file } = await ctx.params;
  const name = decodeURIComponent(file);
  const ext = path.extname(name).toLowerCase();
  if (!/^[\w.\- ]+$/.test(name) || name.startsWith(".") || !TYPES[ext]) return new Response("Not found", { status: 404 });
  const full = path.join(/* turbopackIgnore: true */ DIR, name);
  let stat: fs.Stats;
  try {
    stat = fs.statSync(full);
    if (!stat.isFile()) throw new Error("not a file");
  } catch {
    return new Response("Not found", { status: 404 });
  }
  const stream = Readable.toWeb(fs.createReadStream(full)) as ReadableStream<Uint8Array>;
  return new Response(stream, {
    headers: {
      "Content-Type": TYPES[ext]!,
      "Content-Length": String(stat.size),
      // The .yml says which version is newest: never cache it; installers are versioned by name
      "Cache-Control": ext === ".yml" ? "no-store" : "public, max-age=86400",
      ...(ext !== ".yml" ? { "Content-Disposition": `attachment; filename="${name}"` } : {}),
    },
  });
}
