import { intlExtra, localeOf, t } from "./i18n/core";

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
  const day = k === today ? t("time.today") : k === tmr ? t("time.tomorrow") : fmtDate(d, { weekday: "short", day: "numeric", month: "short" }, tz);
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
/** My profile time zone, for code outside React (set by MeProvider with the clock prefs). */
let profileTz = "Asia/Kolkata";
export const setProfileTz = (tz: unknown) => { if (typeof tz === "string" && tz) profileTz = tz; };
export const getProfileTz = () => profileTz;

/** Intl options for hours and minutes: 24h → "15:05", 12h → "3:05 PM". */
const hm = (): Intl.DateTimeFormatOptions => (prefs.clock === "24h" ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" } : { hour: "numeric", minute: "2-digit", hour12: true });
const upperAmPm = (s: string) => s.replace(/\b(am|pm)\b/g, (x) => x.toUpperCase());

/** A date with a time in the person's clock, e.g. fmtDateTime(d, { day: "numeric", month: "short" }, tz) → "25 Nov, 15:05". */
export function fmtDateTime(d: Date | string | number, o: Intl.DateTimeFormatOptions = {}, tz?: string, locale?: string) {
  return upperAmPm(new Intl.DateTimeFormat(locale ?? localeOf(), { ...(locale ? {} : intlExtra()), ...(tz ? { timeZone: tz } : {}), ...o, ...hm() }).format(new Date(d)));
}
/**
 * A date without a time in the person's language: Hindi month / day names ("25 नव॰"), English otherwise.
 * `locale` overrides it (e.g. "en-US" for a customer's own clock).
 */
export function fmtDate(d: Date | string | number, o: Intl.DateTimeFormatOptions, tz?: string, locale?: string) {
  return new Intl.DateTimeFormat(locale ?? localeOf(), { ...(locale ? {} : intlExtra()), ...(tz ? { timeZone: tz } : {}), ...o }).format(new Date(d));
}
/** Just the time: "15:05" or "3:05 PM". */
export const fmtTime = (d: Date | string | number, tz?: string) => fmtDateTime(d, {}, tz);

/** How many days a weekday (0 = Monday … 6 = Sunday) is after the start of the person's week. */
export const daysIntoWeek = (monFirst: number) => (prefs.weekStart === "sun" ? (monFirst + 1) % 7 : monFirst);

/**
 * The phone's own time zone (Amit 2026-12-07): chat times follow the phone's clock, like WhatsApp and the website.
 * The profile time zone stays for due dates and reminders.
 */
export function deviceTz(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
  } catch {
    return "Asia/Kolkata";
  }
}

/** Short name of a time zone: "IST", "CST", "MST"… (falls back to "GMT+5:30"-style). */
export function zoneLabel(tz: string): string {
  if (tz === "Asia/Kolkata" || tz === "Asia/Calcutta") return "IST";
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "short" }).formatToParts(new Date()).find((p) => p.type === "timeZoneName")?.value ?? tz;
  } catch {
    return tz;
  }
}
/** Adds the zone ("1:00 PM CST") when it isn't the phone's own, so a time never silently means a different clock. */
export const withZone = (s: string, tz: string) => (tz === deviceTz() ? s : `${s} ${zoneLabel(tz)}`);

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
  return t("time.dayAt", { day: fmtDate(x, { day: "numeric", month: "short" }, tz), time: fmtTime(x, tz) });
}

/** Short stamp for a list row (Chats): "8:06 AM" today, "Yesterday", "Mon" this week, else "24 Nov". */
export function fmtListWhen(d: Date | string | number, tz: string) {
  const x = new Date(d);
  const k = dayKey(x, tz);
  const now = Date.now();
  if (k === dayKey(new Date(now), tz)) return fmtTime(x, tz);
  if (k === dayKey(new Date(now - 86400_000), tz)) return t("time.yesterday");
  if (now - x.getTime() < 6 * 86400_000) return fmtDate(x, { weekday: "short" }, tz);
  return fmtDate(x, { day: "numeric", month: "short" }, tz);
}

/** "YYYY-MM-DDTHH:mm" on the wall clock of `tz` → the real moment (ISO). For reminders and lead follow-ups. */
export function localToIso(local: string, tz: string): string {
  const [d, hm = "00:00"] = local.replace(/^local:/, "").split("T");
  const [y, mo, da] = d!.split("-").map(Number) as [number, number, number];
  const [h, mi] = hm.split(":").map(Number) as [number, number];
  const wall = Date.UTC(y, mo - 1, da, h, mi);
  const offsetAt = (ms: number) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
    return Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour) % 24, Number(p.minute)) - ms;
  };
  let guess = wall - offsetAt(wall);
  guess = wall - offsetAt(guess); // second pass gets daylight-saving edges right
  return new Date(guess).toISOString();
}
