import * as SecureStore from "expo-secure-store";
import tokens from "@connect/tokens/tokens.json";

/**
 * Settings → Appearance on the phone (R2-10): density, text size and accent colour, saved on the account and sent by
 * /api/m/me. Kept here (and on the device, so the app opens with them) — AppearanceProvider applies them.
 */
export type Density = "comfortable" | "compact";
export type TextSize = "small" | "default" | "large";
export type Accent = "indigo" | "blue" | "green" | "amber" | "rose";
export type AppearancePrefs = { density: Density; textSize: TextSize; accent: Accent };

export const DEFAULT_PREFS: AppearancePrefs = { density: "comfortable", textSize: "default", accent: "indigo" };
/** Multiplies font sizes (same steps as the website's zoom). */
export const FONT_SCALE: Record<TextSize, number> = { small: 0.92, default: 1, large: 1.12 };

type Pal = typeof tokens.color.light;
const L = tokens.color.light;
const D = tokens.color.dark;

/** Mix a #RRGGBB colour with black (f = share of the colour kept). Derived from tokens, not new colours. */
function darken(hex: string, f: number) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (s: number) => Math.round(((n >> s) & 255) * f).toString(16).padStart(2, "0");
  return `#${ch(16)}${ch(8)}${ch(0)}`;
}

/** Brand colours for each accent, from the token palette (same choices as apps/web globals.css). */
const SOURCES: Record<Exclude<Accent, "indigo">, { c: keyof Pal; tint: keyof Pal; dark: number }> = {
  blue: { c: "info", tint: "infoTint", dark: 0.62 },
  green: { c: "success", tint: "successTint", dark: 0.5 },
  amber: { c: "warning", tint: "warnTint", dark: 0.55 },
  rose: { c: "danger", tint: "dangerTint", dark: 0.62 },
};

export function accentOverride(accent: Accent, scheme: "light" | "dark"): Partial<Pal> {
  if (accent === "indigo" || !SOURCES[accent]) return {};
  const s = SOURCES[accent];
  if (scheme === "light") return { brand: L[s.c], brandHover: darken(L[s.c], 0.85), tint: L[s.tint], brandText: L[s.c] };
  return { brand: darken(D[s.c], s.dark), brandHover: darken(D[s.c], s.dark + 0.1), tint: D[s.tint], brandText: D[s.c] };
}

const KEY = "connect.appearance";
let current: AppearancePrefs = DEFAULT_PREFS;
const listeners = new Set<(p: AppearancePrefs) => void>();

const pick = <T extends string>(list: readonly T[], v: unknown, d: T): T => ((list as readonly unknown[]).includes(v) ? (v as T) : d);
export function cleanPrefs(p: Partial<Record<keyof AppearancePrefs, unknown>> | null | undefined): AppearancePrefs {
  return {
    density: pick(["comfortable", "compact"] as const, p?.density, current.density),
    textSize: pick(["small", "default", "large"] as const, p?.textSize, current.textSize),
    accent: pick(["indigo", "blue", "green", "amber", "rose"] as const, p?.accent, current.accent),
  };
}

export const getAppearancePrefs = () => current;

export function subscribeAppearancePrefs(fn: (p: AppearancePrefs) => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/** Apply (e.g. from /api/m/me or after the person changes it) and remember on the device. */
export function setAppearancePrefs(p: Partial<Record<keyof AppearancePrefs, unknown>> | null | undefined) {
  const next = cleanPrefs(p);
  if (next.density === current.density && next.textSize === current.textSize && next.accent === current.accent) return;
  current = next;
  listeners.forEach((l) => l(current));
  void SecureStore.setItemAsync(KEY, JSON.stringify(current)).catch(() => {});
}

/** The copy saved on the device (used at launch, before /api/m/me answers). */
export async function loadAppearancePrefs() {
  try {
    const v = await SecureStore.getItemAsync(KEY);
    if (v) current = cleanPrefs(JSON.parse(v) as Partial<AppearancePrefs>);
  } catch {}
  return current;
}
