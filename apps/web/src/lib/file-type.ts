/** What a file really is, whatever its name or sender says. Null: something we don't know. */
export function typeOf(b: Uint8Array): { mime: string; ext: string } | null {
  const starts = (...x: number[]) => x.every((v, i) => b[i] === v);
  const text = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (starts(0xff, 0xd8, 0xff)) return { mime: "image/jpeg", ext: "jpg" };
  if (starts(0x89, 0x50, 0x4e, 0x47)) return { mime: "image/png", ext: "png" };
  if (text(0, 4) === "GIF8") return { mime: "image/gif", ext: "gif" };
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return { mime: "image/webp", ext: "webp" };
  if (text(0, 4) === "%PDF") return { mime: "application/pdf", ext: "pdf" };
  if (text(4, 8) === "ftyp") return /^(hei|hev|mif)/.test(text(8, 12)) ? { mime: "image/heic", ext: "heic" } : /^3g/.test(text(8, 12)) ? { mime: "video/3gpp", ext: "3gp" } : { mime: "video/mp4", ext: "mp4" };
  if (/^BEGIN:VCARD/i.test(text(0, 11))) return { mime: "text/vcard", ext: "vcf" };
  return null;
}
