/**
 * Availability + custom status + out of office (member_status), shared by web, phone (via the web API), worker and leads.
 * Decision R2-3: Available, Away, Busy, Do not disturb, Invisible.
 *  - Busy: shows red to others; notifications still delivered.
 *  - Do not disturb: no pushes (worker), as before.
 *  - Invisible: everyone else sees you as Offline (realtime server + statusesOf mask it); notifications delivered.
 *  - "Clear after" (status_expires_at) ends the whole status: back to Available, custom text cleared.
 *  - Out of office (ooo_until) ends by itself after that moment.
 * Leads (round-robin / "on shift" count): only Away and Out of office keep new leads away; Busy, DND and Invisible still get them.
 */
import { and, eq, inArray } from "drizzle-orm";
import * as schema from "../schema/index";
import { STATUS_KINDS, type StatusKind } from "@connect/shared";
import type { DbLike } from "../leads/core";

export { STATUS_KINDS, type StatusKind };
export const isStatusKind = (s: unknown): s is StatusKind => typeof s === "string" && (STATUS_KINDS as readonly string[]).includes(s);
export const STATUS_LABEL: Record<StatusKind, string> = { available: "Available", away: "Away", busy: "Busy", dnd: "Do not disturb", invisible: "Invisible" };

export type ClearAfter = "30m" | "1h" | "4h" | "today" | "week" | "never";
export const CLEAR_AFTER: [ClearAfter, string][] = [["30m", "30 min"], ["1h", "1 hour"], ["4h", "4 hours"], ["today", "Today"], ["week", "This week"], ["never", "Never"]];
export const isClearAfter = (s: unknown): s is ClearAfter => typeof s === "string" && CLEAR_AFTER.some(([k]) => k === s);

type Row = typeof schema.memberStatus.$inferSelect;

/** Parts of "now" in a time zone. */
function zoned(tz: string, now: Date) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "numeric", minute: "numeric", second: "numeric", weekday: "short", hourCycle: "h23" })
      .formatToParts(now)
      .map((x) => [x.type, x.value]),
  );
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), h: Number(p.hour), min: Number(p.minute), s: Number(p.second), dow: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(String(p.weekday)) };
}

/** Offset (ms) of a time zone at a moment: local wall time − UTC. */
function tzOffset(tz: string, at: Date) {
  const z = zoned(tz, at);
  return Date.UTC(z.y, z.m - 1, z.d, z.h, z.min, z.s) - Math.floor(at.getTime() / 1000) * 1000;
}

/** The last millisecond of a calendar day (YYYY-MM-DD) in a time zone. */
export function endOfDayIn(date: string, tz: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return null;
  const wall = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1, 0, 0, 0); // next midnight, as if UTC
  const guess = new Date(wall - tzOffset(tz, new Date(wall)));
  return new Date(wall - tzOffset(tz, guess) - 1);
}

/** When a "Clear after" choice ends (person's time zone for Today / This week; the week ends Sunday, or Saturday if it starts on Sunday). */
export function expiryFor(clear: ClearAfter, tz: string, now = new Date(), weekStart: "mon" | "sun" = "mon"): Date | null {
  const mins = { "30m": 30, "1h": 60, "4h": 240 } as Record<string, number>;
  if (clear === "never") return null;
  if (mins[clear]) return new Date(now.getTime() + mins[clear]! * 60_000);
  const z = zoned(tz, now);
  const today = `${z.y}-${String(z.m).padStart(2, "0")}-${String(z.d).padStart(2, "0")}`;
  const end = endOfDayIn(today, tz) ?? new Date(now.getTime() + 86_400_000);
  if (clear === "today") return end;
  const into = weekStart === "sun" ? (z.dow + 1) % 7 : z.dow; // days since the week started
  return new Date(end.getTime() + (6 - into) * 86_400_000);
}

/** "28 Nov" for the day an out-of-office ends (in the person's own zone). */
export function oooLabel(until: Date, tz: string) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, day: "numeric", month: "short" }).format(new Date(until.getTime() - 1));
}

export interface EffectiveStatus {
  status: StatusKind;
  text: string | null;
  emoji: string | null;
  expiresAt: string | null;
  /** Out of office until (ISO) — only while it's still running. */
  oooUntil: string | null;
  /** "28 Nov" */
  oooLabel: string | null;
  oooMessage: string | null;
}

/** What a member_status row means right now: expired statuses are Available, finished out-of-office is gone. */
export function effectiveStatus(row: Pick<Row, "status" | "statusText" | "statusEmoji" | "statusExpiresAt" | "oooUntil" | "oooMessage"> | null | undefined, tz = "Asia/Kolkata", now = Date.now()): EffectiveStatus {
  const expired = !!row?.statusExpiresAt && row.statusExpiresAt.getTime() < now;
  const ooo = row?.oooUntil && row.oooUntil.getTime() > now ? row.oooUntil : null;
  return {
    status: !row || expired || !isStatusKind(row.status) ? "available" : row.status,
    text: expired ? null : (row?.statusText ?? null),
    emoji: expired ? null : (row?.statusEmoji ?? null),
    expiresAt: expired ? null : (row?.statusExpiresAt?.toISOString() ?? null),
    oooUntil: ooo ? ooo.toISOString() : null,
    oooLabel: ooo ? oooLabel(ooo, tz) : null,
    oooMessage: ooo ? (row?.oooMessage ?? null) : null,
  };
}

/** What other people see: Invisible looks like Available (their dot shows Offline from the realtime server). */
export function publicStatus(s: EffectiveStatus): EffectiveStatus {
  return s.status === "invisible" ? { ...s, status: "available" } : s;
}

/** Everyone's effective status in an organisation. `viewerId` sees their own real status (Invisible); others are masked. */
export async function statusMap(db: DbLike, organizationId: string, viewerId?: string | null, now = Date.now()) {
  const rows = await db.select().from(schema.memberStatus).where(eq(schema.memberStatus.organizationId, organizationId));
  const oooIds = rows.filter((r) => r.oooUntil && r.oooUntil.getTime() > now).map((r) => r.userId);
  const tz = new Map<string, string>();
  if (oooIds.length) {
    const prefs = await db.select({ userId: schema.userPrefs.userId, timezone: schema.userPrefs.timezone }).from(schema.userPrefs).where(inArray(schema.userPrefs.userId, oooIds));
    for (const p of prefs) if (p.timezone) tz.set(p.userId, p.timezone);
  }
  return Object.fromEntries(
    rows.map((r) => {
      const e = effectiveStatus(r, tz.get(r.userId) ?? "Asia/Kolkata", now);
      return [r.userId, r.userId === viewerId ? e : publicStatus(e)];
    }),
  ) as Record<string, EffectiveStatus>;
}

/** One person's effective status (their own view). */
export async function myStatus(db: DbLike, organizationId: string, userId: string, now = Date.now()) {
  const row = await db.query.memberStatus.findFirst({ where: and(eq(schema.memberStatus.organizationId, organizationId), eq(schema.memberStatus.userId, userId)) });
  const tz = row?.oooUntil ? ((await db.query.userPrefs.findFirst({ where: eq(schema.userPrefs.userId, userId), columns: { timezone: true } }))?.timezone ?? "Asia/Kolkata") : "Asia/Kolkata";
  return effectiveStatus(row, tz, now);
}

/** Takes new leads? Away and Out of office don't; Busy, Do not disturb and Invisible still do (R2-3). */
export function takesLeads(row: Pick<Row, "status" | "statusText" | "statusEmoji" | "statusExpiresAt" | "oooUntil" | "oooMessage"> | null | undefined, now = Date.now()) {
  const e = effectiveStatus(row, "UTC", now);
  return e.status !== "away" && !e.oooUntil;
}
