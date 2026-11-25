/**
 * Scheduled send (decision R2-1): write a message now, it's posted later by the worker as if you sent it then.
 * Up to 30 days ahead, at most 25 waiting per person per organisation, text only (no files), in channels, DMs,
 * groups and threads. The worker's 30-second tick posts due ones (processScheduledMessages); if the author is no
 * longer a member, the message isn't posted (status "failed") and they get a notification.
 */
import { and, asc, count, desc, eq, inArray, lte, or, sql } from "drizzle-orm";
import { RealtimeEvent, rooms } from "@connect/shared";
import * as schema from "../schema/index";
import type { Db } from "../index";
import type { Tx } from "../leads/core";
import { createNotification } from "../leads/core";
import { zonedParts, zonedTimeToUtc } from "../leads/shift";
import { ChatError, conversationUrl, MAX_MESSAGE_LENGTH, newChatEffects, readableConversation, requireMember, sendMessage, type ChatEffects } from "./core";
import { reminderLabel } from "./reminders";
import { clipText, plainText } from "./text";

export const SCHEDULE_MAX_AHEAD_MS = 30 * 864e5;
export const SCHEDULE_MAX_PENDING = 25;
/** Presets in the Schedule menu (web + phone). "local:YYYY-MM-DDTHH:mm" = a time in the person's own time zone. */
export const SCHEDULE_PRESETS = { "30m": "In 30 minutes", tomorrow: "Tomorrow 9:00 AM", monday: "Monday 9:00 AM" } as const;
export type SchedulePreset = keyof typeof SCHEDULE_PRESETS;

const UUID = /^[0-9a-f-]{36}$/i;

async function prefsOf(db: Db | Tx, userId: string) {
  const p = await db.query.userPrefs.findFirst({ where: eq(schema.userPrefs.userId, userId), columns: { timezone: true, clock: true } });
  return { tz: p?.timezone ?? "Asia/Kolkata", clock: p?.clock === "24h" ? ("24h" as const) : ("12h" as const) };
}

/** When a choice sends: "30m", "tomorrow" (9:00), "monday" (next Monday 9:00), "local:2026-11-26T09:00" or an ISO time. */
export function scheduleAtFor(when: string, tz: string, now = new Date()): Date {
  let at: Date;
  if (when === "30m") at = new Date(now.getTime() + 30 * 60_000);
  else if (when === "tomorrow" || when === "monday") {
    const p = zonedParts(now, tz);
    const ahead = when === "tomorrow" ? 1 : (8 - p.weekday) % 7 || 7; // weekday: Mon = 1 … Sun = 7
    const d = new Date(Date.UTC(p.year, p.month - 1, p.day + ahead));
    at = zonedTimeToUtc(tz, d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), 9, 0);
  } else {
    const local = /^local:(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(when);
    if (local) at = zonedTimeToUtc(tz, Number(local[1]), Number(local[2]), Number(local[3]), Number(local[4]), Number(local[5]));
    else {
      const t = Date.parse(when);
      if (Number.isNaN(t)) throw new ChatError("Pick when to send it");
      at = new Date(t);
    }
  }
  if (at.getTime() < now.getTime() + 60_000) throw new ChatError("Pick a time at least a minute from now");
  if (at.getTime() > now.getTime() + SCHEDULE_MAX_AHEAD_MS) throw new ChatError("You can schedule up to 30 days ahead");
  return at;
}

function cleanBody(body: string) {
  const b = String(body ?? "").replace(/\r\n/g, "\n").replace(/\s+$/g, "").replace(/^\n+/, "");
  if (!b.trim()) throw new ChatError("Write the message first");
  if (b.length > MAX_MESSAGE_LENGTH) throw new ChatError(`Messages can be up to ${MAX_MESSAGE_LENGTH} characters`);
  return b;
}

const whereOf = (kind: string, name: string | null) => (kind === "channel" || kind === "private" ? `#${name}` : kind === "group" ? "your group" : "a direct message");
const changed = (fx: ChatEffects, userId: string) => fx.emits.push({ rooms: [rooms.user(userId)], event: RealtimeEvent.ChatConversation, payload: { scheduled: true } });

/** Schedule a message (text only). */
export async function scheduleMessage(tx: Tx, fx: ChatEffects, input: { conversationId: string; authorId: string; body: string; when: string; threadRootId?: string | null; now?: Date }) {
  const now = input.now ?? new Date();
  const { conv } = await requireMember(tx, input.conversationId, input.authorId);
  const body = cleanBody(input.body);
  let threadRootId: string | null = null;
  if (input.threadRootId) {
    if (!UUID.test(input.threadRootId)) throw new ChatError("Thread not found", 404);
    const root = await tx.query.messages.findFirst({ where: and(eq(schema.messages.id, input.threadRootId), eq(schema.messages.conversationId, conv.id)) });
    if (!root || root.threadRootId || root.deletedAt) throw new ChatError("Thread not found", 404);
    threadRootId = root.id;
  }
  const s = schema.scheduledMessages;
  const [{ n }] = (await tx.select({ n: count() }).from(s).where(and(eq(s.organizationId, conv.organizationId), eq(s.authorId, input.authorId), eq(s.status, "pending")))) as [{ n: number }];
  if (Number(n) >= SCHEDULE_MAX_PENDING) throw new ChatError(`You can have up to ${SCHEDULE_MAX_PENDING} scheduled messages — send or cancel one first`, 409);
  const { tz, clock } = await prefsOf(tx, input.authorId);
  const sendAt = scheduleAtFor(String(input.when ?? ""), tz, now);
  const [row] = await tx.insert(s).values({ organizationId: conv.organizationId, conversationId: conv.id, threadRootId, authorId: input.authorId, body, sendAt }).returning();
  // The composer's draft for this box is done (same as sending)
  await tx.delete(schema.messageDrafts).where(and(eq(schema.messageDrafts.organizationId, conv.organizationId), eq(schema.messageDrafts.userId, input.authorId), eq(schema.messageDrafts.target, threadRootId ? `${conv.id}:${threadRootId}` : conv.id)));
  changed(fx, input.authorId);
  return { id: row!.id, sendAt: row!.sendAt.toISOString(), label: reminderLabel(row!.sendAt, tz, now, clock) };
}

/** My scheduled messages: waiting ones (soonest first), then ones that couldn't be sent in the last 7 days. */
export async function listScheduled(tx: Tx, organizationId: string, userId: string, opts: { conversationId?: string; now?: Date } = {}) {
  const now = opts.now ?? new Date();
  const s = schema.scheduledMessages;
  const c = schema.conversations;
  const rows = await tx
    .select({ row: s, kind: c.kind, name: c.name })
    .from(s)
    .innerJoin(c, eq(c.id, s.conversationId))
    .where(
      and(
        eq(s.organizationId, organizationId),
        eq(s.authorId, userId),
        opts.conversationId && UUID.test(opts.conversationId) ? eq(s.conversationId, opts.conversationId) : undefined,
        or(eq(s.status, "pending"), and(eq(s.status, "failed"), sql`${s.createdAt} > ${new Date(now.getTime() - 7 * 864e5).toISOString()}::timestamptz`)),
      ),
    )
    .orderBy(desc(sql`${s.status} = 'pending'`), asc(s.sendAt))
    .limit(60);
  const { tz, clock } = await prefsOf(tx, userId);
  const ids = [...new Set(rows.flatMap((r) => [...r.row.body.matchAll(/<@([A-Za-z0-9_-]+)>/g)].map((m) => m[1]!)))];
  const people = ids.length ? await tx.select({ id: schema.users.id, name: schema.users.name, email: schema.users.email }).from(schema.users).where(inArray(schema.users.id, ids)) : [];
  const nm = new Map(people.map((p) => [p.id, p.name || p.email]));
  return rows.map(({ row, kind, name }) => ({
    id: row.id,
    conversationId: row.conversationId,
    threadRootId: row.threadRootId,
    body: row.body,
    text: clipText(plainText(row.body, nm), 200),
    sendAt: row.sendAt.toISOString(),
    label: reminderLabel(row.sendAt, tz, now, clock),
    status: row.status as "pending" | "failed",
    error: row.error,
    where: whereOf(kind, name),
    conversation: { id: row.conversationId, kind, name },
  }));
}
export type ScheduledItem = Awaited<ReturnType<typeof listScheduled>>[number];

async function mine(tx: Tx, userId: string, id: string) {
  if (!UUID.test(id)) throw new ChatError("Scheduled message not found", 404);
  const row = await tx.query.scheduledMessages.findFirst({ where: and(eq(schema.scheduledMessages.id, id), eq(schema.scheduledMessages.authorId, userId)) });
  if (!row) throw new ChatError("Scheduled message not found", 404);
  return row;
}

/** Change the text and/or the time of a waiting message (a failed one can be rescheduled, which makes it wait again). */
export async function updateScheduled(tx: Tx, fx: ChatEffects, userId: string, id: string, patch: { body?: string; when?: string }, now = new Date()) {
  const row = await mine(tx, userId, id);
  if (row.status !== "pending" && row.status !== "failed") throw new ChatError(row.status === "sent" ? "It has already been sent" : "It was cancelled", 409);
  const { tz, clock } = await prefsOf(tx, userId);
  const set: Partial<typeof schema.scheduledMessages.$inferInsert> = {};
  if (patch.body !== undefined) set.body = cleanBody(patch.body);
  if (patch.when) set.sendAt = scheduleAtFor(String(patch.when), tz, now);
  if (row.status === "failed") {
    if (!set.sendAt) throw new ChatError("Pick a new time to send it");
    await requireMember(tx, row.conversationId, userId);
    set.status = "pending";
    set.error = null;
  }
  if (!Object.keys(set).length) return { id, sendAt: row.sendAt.toISOString(), label: reminderLabel(row.sendAt, tz, now, clock) };
  const [u] = await tx.update(schema.scheduledMessages).set(set).where(and(eq(schema.scheduledMessages.id, id), inArray(schema.scheduledMessages.status, ["pending", "failed"]))).returning();
  if (!u) throw new ChatError("It has already been sent", 409);
  changed(fx, userId);
  return { id, sendAt: u.sendAt.toISOString(), label: reminderLabel(u.sendAt, tz, now, clock) };
}

/** Cancel a waiting (or failed) message — it's never sent. */
export async function cancelScheduled(tx: Tx, fx: ChatEffects, userId: string, id: string) {
  await mine(tx, userId, id);
  const gone = await tx
    .update(schema.scheduledMessages)
    .set({ status: "cancelled" })
    .where(and(eq(schema.scheduledMessages.id, id), inArray(schema.scheduledMessages.status, ["pending", "failed"])))
    .returning({ id: schema.scheduledMessages.id });
  if (!gone.length) throw new ChatError("It has already been sent", 409);
  changed(fx, userId);
}

/** "Send now": posts it straight away (normal message rules). */
export async function sendScheduledNow(tx: Tx, fx: ChatEffects, userId: string, id: string) {
  const row = await mine(tx, userId, id);
  if (row.status !== "pending" && row.status !== "failed") throw new ChatError(row.status === "sent" ? "It has already been sent" : "It was cancelled", 409);
  const locked = await tx.select({ id: schema.scheduledMessages.id }).from(schema.scheduledMessages).where(and(eq(schema.scheduledMessages.id, id), inArray(schema.scheduledMessages.status, ["pending", "failed"]))).for("update", { skipLocked: true });
  if (!locked.length) throw new ChatError("It's being sent right now", 409);
  const msg = await sendMessage(tx, fx, { conversationId: row.conversationId, authorId: userId, body: row.body, threadRootId: row.threadRootId, clientId: `sched-${row.id}` });
  await tx.update(schema.scheduledMessages).set({ status: "sent", sentMessageId: msg.id, error: null }).where(eq(schema.scheduledMessages.id, id));
  changed(fx, userId);
  return msg;
}

/**
 * Worker (30-second tick): post every due message once, as its author. Rows are locked (FOR UPDATE SKIP LOCKED) so
 * two workers never send the same one. Each send runs in its own savepoint: one failure doesn't stop the others.
 */
export async function processScheduledMessages(db: Db, now = new Date()): Promise<ChatEffects & { sent: number; failed: number }> {
  const fx = newChatEffects();
  let sent = 0;
  let failed = 0;
  await db.transaction(async (tx) => {
    const s = schema.scheduledMessages;
    const due = await tx.select().from(s).where(and(eq(s.status, "pending"), lte(s.sendAt, now))).orderBy(asc(s.sendAt)).limit(100).for("update", { skipLocked: true });
    for (const row of due) {
      const one = newChatEffects();
      let error: string | null = null;
      let messageId: string | null = null;
      try {
        await tx.transaction(async (sp) => {
          const member = await sp.query.members.findFirst({ where: and(eq(schema.members.organizationId, row.organizationId), eq(schema.members.userId, row.authorId)), columns: { deactivatedAt: true } });
          if (!member || member.deactivatedAt) throw new ChatError("You're no longer in this organisation");
          const r = await readableConversation(sp, row.conversationId, row.authorId);
          if (!r?.member) throw new ChatError("You're no longer a member of this conversation");
          const msg = await sendMessage(sp, one, { conversationId: row.conversationId, authorId: row.authorId, body: row.body, threadRootId: row.threadRootId, clientId: `sched-${row.id}` });
          messageId = msg.id;
        });
      } catch (err) {
        error = err instanceof ChatError ? err.message : "Couldn't send it";
        if (!(err instanceof ChatError)) console.error(JSON.stringify({ level: "error", service: "worker", message: "scheduled send failed", id: row.id, error: err instanceof Error ? err.message : String(err) }));
      }
      if (messageId) {
        await tx.update(s).set({ status: "sent", sentMessageId: messageId, error: null }).where(eq(s.id, row.id));
        fx.notifications.push(...one.notifications);
        fx.emits.push(...one.emits);
        fx.unfurl.push(...one.unfurl);
        sent++;
      } else {
        await tx.update(s).set({ status: "failed", error }).where(eq(s.id, row.id));
        const conv = await tx.query.conversations.findFirst({ where: eq(schema.conversations.id, row.conversationId), columns: { kind: true, name: true } });
        fx.notifications.push(
          await createNotification(tx, {
            organizationId: row.organizationId,
            userId: row.authorId,
            kind: "chat.scheduled_failed",
            priority: "normal",
            title: `Your scheduled message to ${conv ? whereOf(conv.kind, conv.name) : "a conversation"} wasn't sent`,
            body: `${error ?? "Couldn't send it"} · ${clipText(plainText(row.body, new Map()), 140)}`,
            url: conversationUrl(row.conversationId),
          }),
        );
        failed++;
      }
      fx.emits.push({ rooms: [rooms.user(row.authorId)], event: RealtimeEvent.ChatConversation, payload: { scheduled: true } });
    }
  });
  return { ...fx, sent, failed };
}
