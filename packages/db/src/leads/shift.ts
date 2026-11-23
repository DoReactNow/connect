/** Shift hours and time-zone helpers (no external libraries; uses Intl). */

export interface ShiftSettings {
  timezone: string; // e.g. "Asia/Kolkata"
  shiftStart: string; // "20:00"
  shiftEnd: string; // "06:00" (can be past midnight)
  shiftDays: number[]; // ISO weekday the shift STARTS on, 1 = Mon … 7 = Sun
}

const WEEKDAY: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

function hm(s: string): number {
  const [h, m] = s.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/** Wall-clock parts of `date` in `tz`. */
export function zonedParts(date: Date, tz: string) {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]));
  return {
    year: Number(p.year),
    month: Number(p.month),
    day: Number(p.day),
    hour: Number(p.hour),
    minute: Number(p.minute),
    second: Number(p.second),
    weekday: WEEKDAY[p.weekday as string] ?? 1,
  };
}

/** Minutes to add to UTC to get local time in `tz` at `date`. */
export function tzOffsetMinutes(tz: string, date: Date): number {
  const p = zonedParts(date, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000);
}

/** The UTC instant of a local wall-clock time in `tz`. */
export function zonedTimeToUtc(tz: string, y: number, mo: number, d: number, h: number, mi: number): Date {
  const guess = new Date(Date.UTC(y, mo - 1, d, h, mi));
  const off = tzOffsetMinutes(tz, guess);
  const first = new Date(guess.getTime() - off * 60000);
  const off2 = tzOffsetMinutes(tz, first); // correct across DST edges
  return off2 === off ? first : new Date(guess.getTime() - off2 * 60000);
}

/** Is `now` inside a shift? Overnight shifts belong to the day they start on. */
export function isOnShift(s: ShiftSettings, now = new Date()): boolean {
  const p = zonedParts(now, s.timezone);
  const mins = p.hour * 60 + p.minute;
  const start = hm(s.shiftStart);
  const end = hm(s.shiftEnd);
  if (start === end) return s.shiftDays.includes(p.weekday); // 24 h shift
  if (start < end) return mins >= start && mins < end && s.shiftDays.includes(p.weekday);
  if (mins >= start) return s.shiftDays.includes(p.weekday);
  if (mins < end) return s.shiftDays.includes(p.weekday === 1 ? 7 : p.weekday - 1);
  return false;
}

/** The current shift if on shift, otherwise the most recent one that has started. */
export function currentOrLastShift(s: ShiftSettings, now = new Date()): { start: Date; end: Date } {
  const start = hm(s.shiftStart);
  const end = hm(s.shiftEnd);
  const lengthMin = end > start ? end - start : end === start ? 1440 : 1440 - start + end;
  for (let back = 0; back <= 8; back++) {
    const day = new Date(now.getTime() - back * 86400000);
    const p = zonedParts(day, s.timezone);
    if (!s.shiftDays.includes(p.weekday)) continue;
    const st = zonedTimeToUtc(s.timezone, p.year, p.month, p.day, Math.floor(start / 60), start % 60);
    if (st.getTime() > now.getTime()) continue;
    return { start: st, end: new Date(st.getTime() + lengthMin * 60000) };
  }
  const fallback = new Date(now.getTime() - 86400000);
  return { start: fallback, end: now };
}
