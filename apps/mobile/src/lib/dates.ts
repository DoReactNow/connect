/** Date helpers in a person's time zone (tasks are stored in UTC; the server takes local "YYYY-MM-DD[THH:mm]" + tz). */
export function partsIn(d: Date, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour === "24" ? "00" : p.hour}:${p.minute}` };
}
export const dayKey = (d: Date, tz: string) => partsIn(d, tz).date;
/** Same local time tomorrow (or tomorrow, all day). */
export function tomorrowLocal(due: string | null, allDay: boolean, tz: string) {
  const base = due ? new Date(due) : new Date();
  const t = partsIn(new Date(base.getTime() + 86400_000), tz);
  const now = partsIn(new Date(Date.now() + 86400_000), tz);
  const date = due && new Date(due).getTime() > Date.now() ? t.date : now.date;
  return due && !allDay ? `${date}T${t.time}` : date;
}
export function fmtDue(iso: string, allDay: boolean, tz: string) {
  const d = new Date(iso);
  const today = dayKey(new Date(), tz), k = dayKey(d, tz), tmr = dayKey(new Date(Date.now() + 86400_000), tz);
  const day = k === today ? "Today" : k === tmr ? "Tomorrow" : d.toLocaleDateString("en-IN", { timeZone: tz, weekday: "short", day: "numeric", month: "short" });
  return allDay ? day : `${day} ${fmtTime(d, tz)}`;
}

// ---------- Settings → Appearance → Clock and Week starts on ----------
// Saved on the account (same as the web); /api/m/me sends them and MeProvider calls setTimePrefs()
// before the screens render, so every helper below follows the person's choice.

export type Clock = "12h" | "24h";
export type WeekStart = "mon" | "sun";
let prefs: { clock: Clock; weekStart: WeekStart } = { clock: "12h", weekStart: "mon" };
export function setTimePrefs(clock: unknown, weekStart: unknown) {
  prefs = { clock: clock === "24h" ? "24h" : "12h", weekStart: weekStart === "sun" ? "sun" : "mon" };
}
export const timePrefs = () => prefs;

/** Intl options for hours and minutes: 24h → "15:05", 12h → "3:05 PM". */
const hm = (): Intl.DateTimeFormatOptions => (prefs.clock === "24h" ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" } : { hour: "numeric", minute: "2-digit", hour12: true });
const upperAmPm = (s: string) => s.replace(/\b(am|pm)\b/g, (x) => x.toUpperCase());

/** A date with a time in the person's clock, e.g. fmtDateTime(d, { day: "numeric", month: "short" }, tz) → "25 Nov, 15:05". */
export function fmtDateTime(d: Date | string | number, o: Intl.DateTimeFormatOptions = {}, tz?: string, locale = "en-IN") {
  return upperAmPm(new Intl.DateTimeFormat(locale, { ...(tz ? { timeZone: tz } : {}), ...o, ...hm() }).format(new Date(d)));
}
/** Just the time: "15:05" or "3:05 PM". */
export const fmtTime = (d: Date | string | number, tz?: string) => fmtDateTime(d, {}, tz);

/** How many days a weekday (0 = Monday … 6 = Sunday) is after the start of the person's week. */
export const daysIntoWeek = (monFirst: number) => (prefs.weekStart === "sun" ? (monFirst + 1) % 7 : monFirst);

/** Postgres sends "2026-11-24 11:26:00.123+00"; Hermes needs the ISO "T" form. Returns null for empty / bad input. */
export function parseTs(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso.includes("T") ? iso : iso.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00"));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "8:06 AM" for today; "24 Nov at 8:06 AM" for any other day (so old items don't look new). In the person's zone. */
export function fmtStamp(d: Date | string | number, tz: string) {
  const x = new Date(d);
  if (dayKey(x, tz) === dayKey(new Date(), tz)) return fmtTime(x, tz);
  const day = new Intl.DateTimeFormat("en-IN", { timeZone: tz, day: "numeric", month: "short" }).format(x);
  return `${day} at ${fmtTime(x, tz)}`;
}

/** Short stamp for a list row (Chats): "8:06 AM" today, "Yesterday", "Mon" this week, else "24 Nov". */
export function fmtListWhen(d: Date | string | number, tz: string) {
  const x = new Date(d);
  const k = dayKey(x, tz);
  const now = Date.now();
  if (k === dayKey(new Date(now), tz)) return fmtTime(x, tz);
  if (k === dayKey(new Date(now - 86400_000), tz)) return "Yesterday";
  if (now - x.getTime() < 6 * 86400_000) return new Intl.DateTimeFormat("en-IN", { timeZone: tz, weekday: "short" }).format(x);
  return new Intl.DateTimeFormat("en-IN", { timeZone: tz, day: "numeric", month: "short" }).format(x);
}
