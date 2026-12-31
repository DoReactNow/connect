/**
 * Browser-side: make a big photo fit the 2 MB file limit (decision D07, kept 2026-11-25) before uploading, the same way
 * the phone app does (apps/mobile/src/lib/upload.ts: longest side 1600 px, JPEG 75%). Files that are already small,
 * and anything that isn't a still photo (PDFs, GIFs, SVGs), are returned unchanged.
 * `always`: also redraw a small photo. For customers: a redrawn photo no longer says where and on which phone it was taken.
 */
const SHRINKABLE = /^image\/(jpeg|png|webp|heic|heif|bmp)$/i;

export async function shrinkImage(file: File, maxBytes: number, always = false): Promise<File> {
  if ((!always && file.size <= maxBytes) || !SHRINKABLE.test(file.type)) return file;
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    return file; // this browser can't read it (e.g. HEIC outside Safari): the size check will explain
  }
  // Try a few sizes until it fits: 1600 px / 75% first (same as the phone), then smaller
  for (const [side, quality] of [[1600, 0.75], [1280, 0.7], [1024, 0.6]] as const) {
    const scale = Math.min(1, side / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) break;
    ctx.fillStyle = "#fff"; // transparent PNG screenshots → white background in the JPEG
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", quality));
    if (blob && blob.size <= maxBytes) {
      bmp.close();
      return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg", lastModified: file.lastModified });
    }
  }
  bmp.close();
  return file;
}

/**
 * Profile photos: scale down to fit `maxSide` × `maxSide` (default 512) and save as JPEG (~85%), so the upload is
 * small and the avatar route serves a light file. Returns the original file if the browser can't read it
 * (the server then checks type and size and explains).
 */
export async function profilePhoto(file: File, maxSide = 512, quality = 0.85): Promise<File> {
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    return file;
  }
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bmp.width * scale));
  canvas.height = Math.max(1, Math.round(bmp.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bmp.close();
    return file;
  }
  ctx.fillStyle = "#fff"; // transparent PNGs → white background in the JPEG
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", quality));
  return blob ? new File([blob], "photo.jpg", { type: "image/jpeg", lastModified: Date.now() }) : file;
}
