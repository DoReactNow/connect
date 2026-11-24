/**
 * Quick add: "Send GST invoice to Acme @Neha #Billing !high Fri 5pm" → structured task fields.
 * Dates/times are read in the person's own time zone and returned as UTC (decision R10). Pure function.
 */
import { zonedParts, zonedTimeToUtc } from "../leads/shift";

export interface QuickAddContext {
  people: { id: string; name: string }[];
  projects: { id: string; name: string }[];
  timezone: string;
  now?: Date;
}
export interface QuickAddResult {
  title: string;
  assigneeIds: string[];
  projectId: string | null;
  priority: "urgent" | "high" | "medium" | "low" | null;
  labels: string[];
  due: { at: Date; allDay: boolean } | null;
  chips: { kind: "person" | "project" | "priority" | "date" | "label"; text: string }[];
}

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

function addDaysLocal(y: number, m: number, d: number, add: number) {
  const t = new Date(Date.UTC(y, m - 1, d + add));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

function parseTime(tok: string): { h: number; mi: number } | null {
  const m = tok.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (!m) return null;
  let h = Number(m[1]);
  const mi = Number(m[2] ?? 0);
  const ap = m[3]?.toLowerCase();
  if (!ap && !m[2]) return null; // "5" alone is ambiguous → not a time
  if (ap === "pm" && h < 12) h += 12;
  if (ap === "am" && h === 12) h = 0;
  if (h > 23 || mi > 59) return null;
  return { h, mi };
}

export function parseQuickAdd(text: string, ctx: QuickAddContext): QuickAddResult {
  const now = ctx.now ?? new Date();
  const tz = ctx.timezone;
  const today = zonedParts(now, tz);
  const chips: QuickAddResult["chips"] = [];
  let rest = ` ${text.trim()} `;
  const assigneeIds: string[] = [];
  let projectId: string | null = null;
  let priority: QuickAddResult["priority"] = null;
  const labels: string[] = [];

  // @person — longest name match first ("@Ravi Kumar" or "@Ravi")
  const people = [...ctx.people].sort((a, b) => b.name.length - a.name.length);
  rest = rest.replace(/@([\p{L}][\p{L}\p{N}.'-]*(?:\s[\p{L}][\p{L}\p{N}.'-]*)?)/gu, (all, raw: string) => {
    const two = norm(raw);
    const one = norm(raw.split(/\s/)[0]!);
    const hit = people.find((p) => norm(p.name) === two) ?? people.find((p) => norm(p.name).startsWith(one) || norm(p.name.split(/\s/)[0]!) === one);
    if (!hit) return all;
    if (!assigneeIds.includes(hit.id)) assigneeIds.push(hit.id);
    chips.push({ kind: "person", text: hit.name });
    // keep the second word if it wasn't part of the name
    const consumedTwo = norm(hit.name) === two;
    return consumedTwo ? " " : ` ${raw.split(/\s/).slice(1).join(" ")}`;
  });

  // #project
  rest = rest.replace(/#([\p{L}\p{N}_-]+)/gu, (all, raw: string) => {
    const hit = ctx.projects.find((p) => norm(p.name) === norm(raw)) ?? ctx.projects.find((p) => norm(p.name).startsWith(norm(raw)));
    if (!hit) return all;
    projectId = hit.id;
    chips.push({ kind: "project", text: hit.name });
    return " ";
  });

  // !priority
  rest = rest.replace(/(^|\s)!(urgent|high|medium|med|low|p1|p2|p3|p4)\b/gi, (_, sp: string, raw: string) => {
    const map: Record<string, QuickAddResult["priority"]> = { urgent: "urgent", p1: "urgent", high: "high", p2: "high", medium: "medium", med: "medium", p3: "medium", low: "low", p4: "low" };
    priority = map[raw.toLowerCase()] ?? null;
    chips.push({ kind: "priority", text: priority! });
    return sp;
  });

  // +label
  rest = rest.replace(/(^|\s)\+([\p{L}\p{N}_-]{2,30})/gu, (_, sp: string, raw: string) => {
    labels.push(raw.toLowerCase());
    chips.push({ kind: "label", text: raw.toLowerCase() });
    return sp;
  });

  // Dates (the last match wins)
  let day: { y: number; m: number; d: number } | null = null;
  let time: { h: number; mi: number } | null = null;
  const take = (re: RegExp, fn: (m: RegExpMatchArray) => boolean) => {
    rest = rest.replace(re, (...args) => {
      const m = args.slice(0, -2) as unknown as RegExpMatchArray;
      return fn(m) ? " " : (m[0] as string);
    });
  };
  take(/\s(today|tonight|eod)\b/gi, (m) => {
    day = { y: today.year, m: today.month, d: today.day };
    const w = m[1]!.toLowerCase();
    if (w === "tonight") time = { h: 21, mi: 0 };
    if (w === "eod") time = { h: 18, mi: 0 };
    return true;
  });
  take(/\s(tomorrow|tmrw|tmr)\b/gi, () => ((day = addDaysLocal(today.year, today.month, today.day, 1)), true));
  take(/\snext\s+week\b/gi, () => {
    const dow = today.weekday % 7; // Mon=1…Sun=7 → 0..6 with Sun=0
    day = addDaysLocal(today.year, today.month, today.day, ((8 - dow) % 7) || 7);
    return true;
  });
  take(/\sin\s+(\d{1,3})\s+(day|days|week|weeks)\b/gi, (m) => {
    const n = Number(m[1]) * (m[2]!.startsWith("week") ? 7 : 1);
    day = addDaysLocal(today.year, today.month, today.day, n);
    return true;
  });
  take(/\s(?:on\s+)?(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(?:day|nesday|rsday|urday)?\b/gi, (m) => {
    const target = WEEKDAYS.indexOf(m[1]!.toLowerCase().slice(0, 3));
    const cur = today.weekday % 7;
    let add = (target - cur + 7) % 7;
    if (add === 0) add = 7; // "Fri" on a Friday = next Friday
    day = addDaysLocal(today.year, today.month, today.day, add);
    return true;
  });
  take(/\s(\d{1,2})\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b/gi, (m) => {
    const mo = MONTHS.indexOf(m[2]!.toLowerCase().slice(0, 3)) + 1;
    const y = mo < today.month || (mo === today.month && Number(m[1]) < today.day) ? today.year + 1 : today.year;
    day = { y, m: mo, d: Number(m[1]) };
    return true;
  });
  take(/\s(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+(\d{1,2})\b/gi, (m) => {
    const mo = MONTHS.indexOf(m[1]!.toLowerCase().slice(0, 3)) + 1;
    const y = mo < today.month || (mo === today.month && Number(m[2]) < today.day) ? today.year + 1 : today.year;
    day = { y, m: mo, d: Number(m[2]) };
    return true;
  });
  take(/\s(\d{1,2})\/(\d{1,2})\b/g, (m) => {
    // Indian style dd/mm (decision R10: always shown as chips before saving)
    const d = Number(m[1]);
    const mo = Number(m[2]);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
    const y = mo < today.month || (mo === today.month && d < today.day) ? today.year + 1 : today.year;
    day = { y, m: mo, d };
    return true;
  });
  take(/\s(?:at\s+)?(\d{1,2}(?::\d{2})?\s*(?:am|pm)|\d{1,2}:\d{2})\b/gi, (m) => {
    const t = parseTime(m[1]!.replace(/\s+/g, ""));
    if (!t) return false;
    time = t;
    if (!day) {
      // a time alone = today, or tomorrow if that time has passed
      const passed = t.h * 60 + t.mi <= today.hour * 60 + today.minute;
      day = passed ? addDaysLocal(today.year, today.month, today.day, 1) : { y: today.year, m: today.month, d: today.day };
    }
    return true;
  });

  let due: QuickAddResult["due"] = null;
  if (day) {
    const dd = day as { y: number; m: number; d: number };
    const tt = time as { h: number; mi: number } | null;
    const allDay = !tt;
    const at = zonedTimeToUtc(tz, dd.y, dd.m, dd.d, tt?.h ?? 23, tt?.mi ?? 59);
    due = { at, allDay };
    const label = new Intl.DateTimeFormat("en-IN", { timeZone: tz, weekday: "short", day: "numeric", month: "short", ...(allDay ? {} : { hour: "numeric", minute: "2-digit" }) }).format(at);
    chips.push({ kind: "date", text: label });
  }

  const title = rest.replace(/\s+/g, " ").trim();
  return { title, assigneeIds, projectId, priority, labels, due, chips };
}
