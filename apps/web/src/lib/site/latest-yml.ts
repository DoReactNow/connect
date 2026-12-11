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

export type MacFile = { file: string; size: number | null };
export type MacRelease = { version: string; arm64: MacFile; x64: MacFile };

/** latest-mac.yml: the two .dmg downloads (Apple Silicon "-arm64.dmg", Intel "-x64.dmg"). The .zip files are for auto-update. */
export function parseLatestMacYml(text: string): MacRelease | null {
  const version = text.match(/^version:\s*['"]?([\w.-]+)['"]?\s*$/m)?.[1];
  const dmg = (arch: "arm64" | "x64"): MacFile | null => {
    const m = text.match(new RegExp(`^\\s*-\\s*url:\\s*['"]?([\\w.-]+-${arch}\\.dmg)['"]?\\s*$`, "m"));
    if (!m) return null;
    const size = text.slice(m.index! + m[0].length).split(/^\s*-\s*url:/m)[0]!.match(/^\s*size:\s*(\d+)\s*$/m)?.[1];
    return { file: m[1]!, size: size ? Number(size) : null };
  };
  const arm64 = dmg("arm64");
  const x64 = dmg("x64");
  return version && arm64 && x64 ? { version, arm64, x64 } : null;
}

/** "84.2 MB" */
export function formatSize(bytes: number | null): string | null {
  if (!bytes || bytes <= 0) return null;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
