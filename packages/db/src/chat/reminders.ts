/**
 * "Remind me about this message" (web More menu, phone long-press sheet). One pending reminder per person per
 * message; the worker's 30-second tick sends it once as a normal "chat.reminder" notification.
 */
import { and, asc, eq, inArray, isNull, lte } from "drizzle-orm";
import * as schema from "../schema/index";
import type { Db } from "../index";
import type { Tx } from "../leads/core";
import { createNotification } from "../leads/core";
import { zonedParts, zonedTimeToUtc } from "../leads/shift";
import { ChatError, conversationUrl, newChatEffects, readableConversation, type ChatEffects } from "./core";
import { clipText, plainText } from "./text";

export const REMINDER_CHOICES = { "20m": "In 20 minutes", "1h": "In 1 hour", "3h": "In 3 hours", tomorrow: "Tomorrow 9:00 AM" } as const;
export type ReminderChoice = keyof typeof REMINDER_CHOICES;
const MAX_AHEAD_MS = 366 * 864e5;

export async function timezoneOf(db: Db | Tx, userId: string) {
  return (await db.query.userPrefs.findFirst({ where: eq(schema.userPrefs.userId, userId), columns: { timezone: true } }))?.timezone ?? "Asia/Kolkata";
}

/** Time zone + 12/24-hour clock (Settings → Appearance) for labels like "set for 15:00". */
async function prefsOf(db: Db | Tx, userId: string) {
  const p = await db.query.userPrefs.findFirst({ where: eq(schema.userPrefs.userId, userId), columns: { timezone: true, clock: true } });
  return { tz: p?.timezone ?? "Asia/Kolkata", clock: p?.clock === "24h" ? ("24h" as const) : ("12h" as const) };
}

/** When a choice fires: 20 min / 1 h / 3 h from now, or 9:00 tomorrow in the person's time zone. */
export function remindAtFor(choice: ReminderChoice, tz: string, now = new Date()): Date {
  if (choice === "20m") return new Date(now.getTime() + 20 * 60_000);
  if (choice === "1h") return new Date(now.getTime() + 3600_000);
  if (choice === "3h") return new Date(now.getTime() + 3 * 3600_000);
  const p = zonedParts(now, tz);
  const next = new Date(Date.UTC(p.year, p.month - 1, p.day + 1));
  return zonedTimeToUtc(tz, next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), 9, 0);
}

/** "3:00 PM", "Tomorrow 9:00 AM" or "Fri 27 Nov, 9:00 AM" — in the person's time zone. */
export function reminderLabel(at: Date, tz: string, now = new Date(), clock: "12h" | "24h" = "12h"): string {
  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const time = new Intl.DateTimeFormat("en-IN", { timeZone: tz, hour: clock === "24h" ? "2-digit" : "numeric", minute: "2-digit", hourCycle: clock === "24h" ? "h23" : "h12" }).format(at).toUpperCase();
  if (day(at) === day(now)) return time;
  if (day(at) === day(new Date(now.getTime() + 864e5))) return `Tomorrow ${time}`;
  return `${new Intl.DateTimeFormat("en-IN", { timeZone: tz, weekday: "short", day: "numeric", month: "short" }).format(at)}, ${time}`;
}

/** A preset ("20m" …) or an exact time (ISO string, from the web's date-time field). */
export function parseReminderWhen(when: string, tz: string, now = new Date()): Date {
  if (when in REMINDER_CHOICES) return remindAtFor(when as ReminderChoice, tz, now);
  const t = Date.parse(when);
  if (Number.isNaN(t)) throw new ChatError("Pick a time for the reminder");
  const at = new Date(t);
  if (at.getTime() < now.getTime() + 60_000) throw new ChatError("Pick a time in the future");
  if (at.getTime() > now.getTime() + MAX_AHEAD_MS) throw new ChatError("Reminders can be up to a year ahead");
  return at;
}

/** Set (or move) my reminder for a message I can read. Call inside withOrg. */
export async function setMessageReminder(tx: Tx, input: { messageId: string; userId: string; when: string; now?: Date }) {
  const now = input.now ?? new Date();
  if (!/^[0-9a-f-]{36}$/i.test(input.messageId)) throw new ChatError("Message not found", 404);
  const msg = await tx.query.messages.findFirst({ where: eq(schema.messages.id, input.messageId) });
  if (!msg || msg.deletedAt || msg.kind === "system") throw new ChatError("Message not found", 404);
  if (!(await readableConversation(tx, msg.conversationId, input.userId))) throw new ChatError("Message not found", 404);
  const { tz, clock } = await prefsOf(tx, input.userId);
  const remindAt = parseReminderWhen(input.when, tz, now);
  const r = schema.messageReminders;
  await tx.delete(r).where(and(eq(r.userId, input.userId), eq(r.messageId, msg.id), isNull(r.sentAt)));
  const [row] = await tx.insert(r).values({ organizationId: msg.organizationId, userId: input.userId, messageId: msg.id, conversationId: msg.conversationId, remindAt }).returning();
  return { id: row!.id, messageId: msg.id, remindAt: row!.remindAt.toISOString(), label: reminderLabel(row!.remindAt, tz, now, clock) };
}

export async function cancelMessageReminder(tx: Tx, userId: string, reminderId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(reminderId)) throw new ChatError("Reminder not found", 404);
  const r = schema.messageReminders;
  const gone = await tx.delete(r).where(and(eq(r.id, reminderId), eq(r.userId, userId), isNull(r.sentAt))).returning({ id: r.id });
  if (!gone.length) throw new ChatError("Reminder not found", 404);
}

/** My pending reminders (soonest first), optionally for one message — with enough to show them in a list. */
export async function listMyReminders(tx: Tx, organizationId: string, userId: string, opts: { messageId?: string; now?: Date } = {}) {
  const r = schema.messageReminders;
  const m = schema.messages;
  const c = schema.conversations;
  if (opts.messageId && !/^[0-9a-f-]{36}$/i.test(opts.messageId)) return [];
  const rows = await tx
    .select({ id: r.id, messageId: r.messageId, conversationId: r.conversationId, remindAt: r.remindAt, body: m.body, authorId: m.authorId, threadRootId: m.threadRootId, deletedAt: m.deletedAt, kind: c.kind, name: c.name })
    .from(r)
    .innerJoin(m, eq(m.id, r.messageId))
    .innerJoin(c, eq(c.id, r.conversationId))
    .where(and(eq(r.organizationId, organizationId), eq(r.userId, userId), isNull(r.sentAt), opts.messageId ? eq(r.messageId, opts.messageId) : undefined))
    .orderBy(asc(r.remindAt))
    .limit(50);
  const { tz, clock } = await prefsOf(tx, userId);
  const ids = [...new Set(rows.flatMap((x) => [x.authorId ?? "", ...[...x.body.matchAll(/<@([A-Za-z0-9_-]+)>/g)].map((mm) => mm[1]!)]).filter(Boolean))];
  const people = ids.length ? await tx.select({ id: schema.users.id, name: schema.users.name, email: schema.users.email }).from(schema.users).where(inArray(schema.users.id, ids)) : [];
  const nm = new Map(people.map((p) => [p.id, p.name || p.email]));
  return rows
    .filter((x) => !x.deletedAt)
    .map((x) => ({
      id: x.id,
      messageId: x.messageId,
      conversationId: x.conversationId,
      remindAt: x.remindAt.toISOString(),
      label: reminderLabel(x.remindAt, tz, opts.now, clock),
      authorName: nm.get(x.authorId ?? "") ?? "Someone",
      where: whereOf(x.kind, x.name),
      text: clipText(plainText(x.body, nm) || "Sent a file", 140),
      url: conversationUrl(x.conversationId, x.threadRootId ?? x.messageId),
    }));
}
export type MyReminder = Awaited<ReturnType<typeof listMyReminders>>[number];

const whereOf = (kind: string, name: string | null) => (kind === "channel" || kind === "private" ? `#${name}` : kind === "group" ? "your group" : "a direct message");

/**
 * Worker (30-second tick): send every reminder that's due, once. Skipped (marked sent, nothing made) when the
 * message was deleted, the person can't read the conversation any more, or they left the organisation.
 */
export async function processMessageReminders(db: Db, now = new Date()): Promise<ChatEffects & { sent: number; skipped: number }> {
  const fx = newChatEffects();
  let sent = 0;
  let skipped = 0;
  await db.transaction(async (tx) => {
    const r = schema.messageReminders;
    const due = await tx.select().from(r).where(and(isNull(r.sentAt), lte(r.remindAt, now))).orderBy(asc(r.remindAt)).limit(200).for("update", { skipLocked: true });
    for (const rem of due) {
      await tx.update(r).set({ sentAt: now }).where(eq(r.id, rem.id));
      const msg = await tx.query.messages.findFirst({ where: eq(schema.messages.id, rem.messageId) });
      const member = await tx.query.members.findFirst({ where: and(eq(schema.members.organizationId, rem.organizationId), eq(schema.members.userId, rem.userId)), columns: { deactivatedAt: true } });
      const access = msg && !msg.deletedAt && member && !member.deactivatedAt ? await readableConversation(tx, rem.conversationId, rem.userId) : null;
      if (!msg || !access) {
        skipped++;
        continue;
      }
      const ids = [...new Set([msg.authorId ?? "", ...msg.mentions].filter(Boolean))];
      const people = ids.length ? await tx.select({ id: schema.users.id, name: schema.users.name, email: schema.users.email }).from(schema.users).where(inArray(schema.users.id, ids)) : [];
      const nm = new Map(people.map((p) => [p.id, p.name || p.email]));
      const bot = (msg.data as { bot?: { name?: string } } | null)?.bot?.name;
      const author = bot ?? nm.get(msg.authorId ?? "") ?? "Someone";
      fx.notifications.push(
        await createNotification(tx, {
          organizationId: rem.organizationId,
          userId: rem.userId,
          actorId: msg.authorId,
          kind: "chat.reminder",
          priority: "normal",
          title: `Reminder: message from ${author} in ${whereOf(access.conv.kind, access.conv.name)}`,
          body: clipText(plainText(msg.body, nm) || "Sent a file", 180),
          url: conversationUrl(msg.conversationId, msg.threadRootId ?? msg.id),
        }),
      );
      sent++;
    }
  });
  return { ...fx, sent, skipped };
}
