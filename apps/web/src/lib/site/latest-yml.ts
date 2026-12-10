/** The bits of electron-builder's latest.yml that the download page needs. No YAML library: the file is flat. */
export type DesktopRelease = { version: string; file: string; size: number | null; releaseDate: string | null };

const SAFE_FILE = /^[\w.\- ]+\.exe$/;

export function parseLatestYml(text: string): DesktopRelease | null {
  const pick = (re: RegExp) => text.match(re)?.[1]?.trim().replace(/^['"]|['"]$/g, "") ?? null;
  const version = pick(/^version:\s*(.+)$/m);
  // "path:" is the installer; some files only list it under "files: - url:"
  const file = pick(/^path:\s*(.+)$/m) ?? pick(/^\s*-\s*url:\s*(.+)$/m);
  if (!version || !file || !SAFE_FILE.test(file)) return null;
  // The installer's size: the first "size:" after its "url:" line in the files list
  const at = text.search(new RegExp(`url:\\s*['"]?${file.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
  const sizeText = at >= 0 ? text.slice(at).match(/^\s*size:\s*(\d+)\s*$/m)?.[1] : undefined;
  return { version, file, size: sizeText ? Number(sizeText) : null, releaseDate: pick(/^releaseDate:\s*(.+)$/m) };
}

/** "84.2 MB" */
export function formatSize(bytes: number | null): string | null {
  if (!bytes || bytes <= 0) return null;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
