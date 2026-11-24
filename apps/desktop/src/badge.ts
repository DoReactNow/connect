/**
 * Tiny pixel painter for the tray / dock / taskbar badges (board DTray). Pure — tested in test/badge.test.cjs.
 * Works on Electron's raw bitmaps: BGRA bytes, premultiplied alpha (nativeImage.toBitmap / createFromBitmap).
 */
export type RGB = readonly [number, number, number];
export interface Bitmap {
  data: Buffer;
  width: number;
  height: number;
}

export const RED: RGB = [0xdc, 0x26, 0x26]; // tokens: busy / danger
export const GREY: RGB = [0x9c, 0xa3, 0xaf]; // tokens: offline (muted badge while notifications are paused)
export const WHITE: RGB = [0xff, 0xff, 0xff];

/** Dock / taskbar text: nothing, 1–9, or 9+ (board: "1", "7", "9+"). */
export function badgeText(n: number) {
  return n <= 0 ? "" : n > 9 ? "9+" : String(Math.floor(n));
}

export function blank(width: number, height: number): Bitmap {
  return { data: Buffer.alloc(width * height * 4), width, height };
}

/** Paint `color` over pixel (x, y) with coverage 0..1 (source-over, premultiplied). */
function blend(b: Bitmap, x: number, y: number, color: RGB, cover: number) {
  if (x < 0 || y < 0 || x >= b.width || y >= b.height || cover <= 0) return;
  const i = (y * b.width + x) * 4;
  const a = Math.min(1, cover);
  const d = b.data;
  d[i] = Math.round(color[2] * a + d[i]! * (1 - a));
  d[i + 1] = Math.round(color[1] * a + d[i + 1]! * (1 - a));
  d[i + 2] = Math.round(color[0] * a + d[i + 2]! * (1 - a));
  d[i + 3] = Math.round(255 * a + d[i + 3]! * (1 - a));
}

/** Fill any shape given by `inside(x, y)` (pixel-space floats), 4×4 supersampled so the edges are smooth. */
function fillShape(b: Bitmap, box: [number, number, number, number], inside: (x: number, y: number) => boolean, color: RGB) {
  const [x0, y0, x1, y1] = box;
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(b.height, Math.ceil(y1)); y++)
    for (let x = Math.max(0, Math.floor(x0)); x < Math.min(b.width, Math.ceil(x1)); x++) {
      let hits = 0;
      for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) if (inside(x + (sx + 0.5) / 4, y + (sy + 0.5) / 4)) hits++;
      blend(b, x, y, color, hits / 16);
    }
}

export function fillCircle(b: Bitmap, cx: number, cy: number, r: number, color: RGB) {
  fillShape(b, [cx - r, cy - r, cx + r, cy + r], (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r, color);
}

/** Make a round hole (transparent) — keeps the dot readable on top of the glyph. */
export function clearCircle(b: Bitmap, cx: number, cy: number, r: number) {
  for (let y = Math.max(0, Math.floor(cy - r)); y < Math.min(b.height, Math.ceil(cy + r)); y++)
    for (let x = Math.max(0, Math.floor(cx - r)); x < Math.min(b.width, Math.ceil(cx + r)); x++)
      if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r) b.data.fill(0, (y * b.width + x) * 4, (y * b.width + x) * 4 + 4);
}

export function fillPill(b: Bitmap, x: number, y: number, w: number, h: number, color: RGB) {
  const r = h / 2;
  fillShape(b, [x, y, x + w, y + h], (px, py) => {
    const cx = Math.min(Math.max(px, x + r), x + w - r);
    return (px - cx) ** 2 + (py - (y + r)) ** 2 <= r * r;
  }, color);
}

/** Keep the shape (alpha) of an image, paint it one colour — template tray glyph → black or white. */
export function recolor(b: Bitmap, color: RGB) {
  const d = b.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3]! / 255;
    d[i] = Math.round(color[2] * a);
    d[i + 1] = Math.round(color[1] * a);
    d[i + 2] = Math.round(color[0] * a);
  }
}

// 5×7 pixel digits (and "+") for the count badges
const FONT: Record<string, string[]> = {
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
};

export const textWidth = (text: string, scale: number) => (text.length ? text.length * 5 * scale + (text.length - 1) * scale : 0);

export function drawText(b: Bitmap, text: string, x: number, y: number, scale: number, color: RGB) {
  let cx = x;
  for (const ch of text) {
    const g = FONT[ch];
    if (g)
      g.forEach((row, ry) => {
        for (let rx = 0; rx < 5; rx++)
          if (row[rx] === "1") for (let sy = 0; sy < scale; sy++) for (let sx = 0; sx < scale; sx++) blend(b, Math.round(cx + rx * scale + sx), Math.round(y + ry * scale + sy), color, 1);
      });
    cx += 6 * scale;
  }
}

/** Red (or grey) dot in the top-right corner with a clear ring round it — the macOS menu-bar unread mark. */
export function drawDot(b: Bitmap, color: RGB = RED) {
  const r = b.width * 0.22;
  const cx = b.width - r - 0.5;
  const cy = r + 0.5;
  clearCircle(b, cx, cy, r + b.width * 0.07);
  fillCircle(b, cx, cy, r, color);
}

/** Count pill ("1", "7", "9+") in the top-right corner, white digits — dock icon (paused = grey) and Windows overlay. `size` = pill height / image height. */
export function drawCountBadge(b: Bitmap, text: string, color: RGB = RED, size = 1) {
  if (!text) return;
  const scale = Math.max(1, Math.floor((b.height * size) / 11));
  const h = Math.min(b.height, 7 * scale + 4 * scale);
  const w = Math.min(b.width, Math.max(h, textWidth(text, scale) + 4 * scale));
  const x = b.width - w;
  fillPill(b, x, 0, w, h, color);
  drawText(b, text, x + Math.round((w - textWidth(text, scale)) / 2), Math.round((h - 7 * scale) / 2), scale, WHITE);
}
