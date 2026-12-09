/**
 * Chat dates in the person's own time zone (Settings → Appearance → Time zone), so the server and the browser
 * draw the same day lines and times (no hydration flash when the browser is in another zone). Pure helpers.
 */

const keyFmt = new Map<string, Intl.DateTimeFormat>();

/** "2026-12-10" for the calendar day of `d` in `tz` (the browser's zone when tz is empty). */
export function dayKey(d: Date | string | number, tz?: string): string {
  const k = tz ?? "";
  let f = keyFmt.get(k);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", { ...(tz ? { timeZone: tz } : {}), year: "numeric", month: "2-digit", day: "2-digit" });
    keyFmt.set(k, f);
  }
  return f.format(new Date(d));
}

/** True when both moments fall on the same calendar day in `tz`. */
export const sameDay = (a: Date | string | number, b: Date | string | number, tz?: string) => dayKey(a, tz) === dayKey(b, tz);

/** Whole calendar days from `a` to `b` in `tz` (b later → positive). */
export function calendarDaysBetween(a: Date | string | number, b: Date | string | number, tz?: string): number {
  const toUtc = (k: string) => {
    const [y, m, d] = k.split("-").map(Number);
    return Date.UTC(y!, m! - 1, d!);
  };
  return Math.round((toUtc(dayKey(b, tz)) - toUtc(dayKey(a, tz))) / 86400000);
}

/** Day line in a conversation: "Today", "Yesterday", or "Wednesday, 9 December". */
export function chatDayLabel(iso: string, o: { tz?: string; locale?: string; today: string; yesterday: string; now?: number }): string {
  const now = o.now ?? Date.now();
  const k = dayKey(iso, o.tz);
  if (k === dayKey(now, o.tz)) return o.today;
  if (calendarDaysBetween(iso, now, o.tz) === 1) return o.yesterday;
  return new Date(iso).toLocaleDateString(o.locale ?? "en-IN", { ...(o.tz ? { timeZone: o.tz } : {}), weekday: "long", day: "numeric", month: "long" });
}
