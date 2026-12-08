/**
 * Task detail extras on the phone (phone parity B4, 2026-12-09): the extra parts of GET /api/tasks/<key> the task
 * screen now shows, and small helpers shared by the sections in this folder. Same rules as the website's task drawer.
 */

export type ChangeType = "more_time" | "need_info" | "blocked" | "cant_do";
export const CHANGE_TYPES: ChangeType[] = ["more_time", "need_info", "blocked", "cant_do"];
export type Freq = "daily" | "weekdays" | "weekly" | "monthly";
export type LinkedTask = { id: string; key: string; title: string; done: boolean };
export type Attachment = { id: string; name: string; mime: string; size: number; uploaderId: string | null; createdAt: string };
export type CustomField = { id: string; name: string; type: "text" | "number" | "select" | "date"; options?: string[] };
export type ChangeRequest = { type: ChangeType; reason: string; proposedDueAt: string | null; byUserId: string; toUserId: string | null; at: string };

/** The parts of the task detail the extras need (the screen's own Detail type adds these). */
export type DetailExtras = {
  recurrence: { freq: Freq; interval?: number } | null;
  customValues: Record<string, unknown>;
  fields: CustomField[];
  attachments: Attachment[];
  blockers: LinkedTask[];
  blocking: LinkedTask[];
  estimateMinutes: number | null;
  loggedMinutes: number;
  changeRequest: ChangeRequest | null;
};

/** 90 → "1h 30m" (same as the website). */
export function fmtMinutes(m: number | null | undefined) {
  if (m == null) return "";
  const h = Math.floor(m / 60), r = m % 60;
  return h && r ? `${h}h ${r}m` : h ? `${h}h` : `${r}m`;
}

/** "4h 30m", "4.5h", "90m", "2" (hours) → minutes (same as the website). */
export function parseMinutes(s: string): number | null {
  const t = s.trim().toLowerCase();
  if (!t) return null;
  if (/^\d+(\.\d+)?$/.test(t)) return Math.round(Number(t) * 60);
  const h = t.match(/(\d+(?:\.\d+)?)\s*h/), m = t.match(/(\d+)\s*m/);
  if (!h && !m) return null;
  return Math.round((h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0));
}

export const fileSize = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
export const fileExt = (n: string) => (n.includes(".") ? n.split(".").pop()!.slice(0, 4).toUpperCase() : "FILE");
/** "2026-12-24" → a date at noon UTC, so formatting it never slips a day. */
export const dayToDate = (day: string) => {
  const [y, m, d] = day.slice(0, 10).split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d, 12));
};
