/**
 * Settings → Appearance → Clock and Week starts on, applied to how times and weeks are shown.
 * Pure helpers (safe on server and client). Client components read the person's choice with
 * useTimePrefs() (components/time-prefs.tsx); server pages call getTimePrefs() (lib/time-prefs.ts).
 * Emails and push text are written on the server for many people at once, so they stay 12-hour.
 */
export type Clock = "12h" | "24h";
export type WeekStart = "mon" | "sun";
/** locale: Intl locale for day/month names — "en-IN", or "hi-IN-u-nu-latn" when the app is in Hindi (Western digits). */
export type TimePrefs = { clock: Clock; weekStart: WeekStart; locale: string };
export const DEFAULT_TIME_PREFS: TimePrefs = { clock: "12h", weekStart: "mon", locale: "en-IN" };

export const asClock = (v: unknown): Clock => (v === "24h" ? "24h" : "12h");
export const asWeekStart = (v: unknown): WeekStart => (v === "sun" ? "sun" : "mon");

/** Intl options for hours and minutes: 24h → "15:05", 12h → "3:05 PM". */
export const hm = (clock: Clock): Intl.DateTimeFormatOptions =>
  clock === "24h" ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" } : { hour: "numeric", minute: "2-digit", hour12: true };

const upperAmPm = (s: string) => s.replace(/\b(am|pm)\b/g, (x) => x.toUpperCase());

/** A date with a time, e.g. fmtDateTime(d, clock, { day: "numeric", month: "short" }, tz) → "25 Nov, 15:05" / "25 Nov, 3:05 PM". */
export function fmtDateTime(d: Date | string | number, clock: Clock, o: Intl.DateTimeFormatOptions = {}, tz?: string, locale = "en-IN") {
  return upperAmPm(new Intl.DateTimeFormat(locale, { ...(tz ? { timeZone: tz } : {}), ...o, ...hm(clock) }).format(new Date(d)));
}

/** Just the time: "15:05" or "3:05 PM". */
export const fmtTime = (d: Date | string | number, clock: Clock, tz?: string, locale = "en-IN") => fmtDateTime(d, clock, {}, tz, locale);

/** Short weekday names in order, starting on the chosen day. */
export function weekdayLabels(ws: WeekStart, locale = "en-IN"): string[] {
  const en = ws === "sun" ? ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  if (locale.startsWith("en")) return en;
  // 2023-01-01 was a Sunday
  const f = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  return Array.from({ length: 7 }, (_, i) => f.format(new Date(Date.UTC(2023, 0, 1 + i + (ws === "sun" ? 0 : 1)))));
}

/** How many days a weekday (JS getDay(): 0 = Sunday) is after the start of the week. */
export const daysIntoWeek = (jsDay: number, ws: WeekStart) => (ws === "sun" ? jsDay : (jsDay + 6) % 7);
