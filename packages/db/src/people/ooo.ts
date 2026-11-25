/**
 * Out of office: an end date (required, the person's time zone) + an optional auto-reply.
 * While it runs, a direct message (dm only — not channels or groups) to that person gets one automatic reply
 * from them per conversation per 24 hours, marked data.autoReply = true. It ends by itself after ooo_until.
 *
 * The hook: sendMessage (chat/core.ts) calls maybeAutoReplyOOO(tx, fx, conv, msg) after it has sent a top-level DM.
 */
import { and, eq, gt, sql } from "drizzle-orm";
import { RealtimeEvent, rooms } from "@connect/shared";
import * as schema from "../schema/index";
import type { Tx } from "../leads/core";
import type { ChatEffects, Conversation, Message } from "../chat/core";
import { endOfDayIn, oooLabel } from "./status";

export const AUTO_REPLY_PREFIX = "↩︎ Automatic reply: ";
export const DEFAULT_OOO_MESSAGE = "I'm out of office until {date} and will reply when I'm back.";
export const AUTO_REPLY_EVERY_MS = 24 * 60 * 60 * 1000;
const MAX_DAYS = 366;

/** The auto-reply text with {date} filled in. */
export function oooReplyText(message: string | null | undefined, until: Date, tz: string) {
  return (message?.trim() || DEFAULT_OOO_MESSAGE).replaceAll("{date}", oooLabel(until, tz));
}

/** Set (or change) my out of office. `until` = YYYY-MM-DD, the last day away, in my time zone. */
export async function setOutOfOffice(tx: Tx, organizationId: string, userId: string, input: { until: string; message?: string | null }, tz: string, now = new Date()) {
  const until = endOfDayIn(String(input.until ?? ""), tz);
  if (!until) throw new Error("Pick the date you're back");
  if (until.getTime() <= now.getTime()) throw new Error("Pick a date from today on");
  if (until.getTime() - now.getTime() > MAX_DAYS * 86_400_000) throw new Error("Out of office can be up to a year");
  const message = input.message?.trim().slice(0, 500) || null;
  const values = { oooUntil: until, oooMessage: message, updatedAt: now };
  await tx
    .insert(schema.memberStatus)
    .values({ organizationId, userId, ...values })
    .onConflictDoUpdate({ target: [schema.memberStatus.organizationId, schema.memberStatus.userId], set: values });
  return { until, message, label: oooLabel(until, tz) };
}

export async function clearOutOfOffice(tx: Tx, organizationId: string, userId: string) {
  await tx
    .update(schema.memberStatus)
    .set({ oooUntil: null, oooMessage: null, updatedAt: new Date() })
    .where(and(eq(schema.memberStatus.organizationId, organizationId), eq(schema.memberStatus.userId, userId)));
}

/**
 * After a top-level message in a DM: if the other person is out of office, post their automatic reply
 * (once per conversation per 24 hours; never in reply to another automatic reply).
 */
export async function maybeAutoReplyOOO(tx: Tx, fx: ChatEffects, conv: Conversation, msg: Message, now = new Date()) {
  if (conv.kind !== "dm" || msg.kind !== "text" || msg.threadRootId || !msg.authorId) return null;
  if ((msg.data as { autoReply?: boolean } | null)?.autoReply) return null;
  const members = await tx.select({ userId: schema.conversationMembers.userId }).from(schema.conversationMembers).where(eq(schema.conversationMembers.conversationId, conv.id));
  const other = members.map((m) => m.userId).find((u) => u !== msg.authorId);
  if (!other) return null; // note to self
  const st = await tx.query.memberStatus.findFirst({ where: and(eq(schema.memberStatus.organizationId, conv.organizationId), eq(schema.memberStatus.userId, other)) });
  if (!st?.oooUntil || st.oooUntil.getTime() <= now.getTime()) return null;
  const recent = await tx.query.messages.findFirst({
    where: and(
      eq(schema.messages.conversationId, conv.id),
      eq(schema.messages.authorId, other),
      gt(schema.messages.createdAt, new Date(now.getTime() - AUTO_REPLY_EVERY_MS)),
      sql`(${schema.messages.data} ->> 'autoReply') = 'true'`,
    ),
    columns: { id: true },
  });
  if (recent) return null;
  const tz = (await tx.query.userPrefs.findFirst({ where: eq(schema.userPrefs.userId, other), columns: { timezone: true } }))?.timezone ?? "Asia/Kolkata";
  const body = AUTO_REPLY_PREFIX + oooReplyText(st.oooMessage, st.oooUntil, tz);
  const [c] = await tx
    .update(schema.conversations)
    .set({ lastSeq: sql`${schema.conversations.lastSeq} + 1`, lastMessageAt: now })
    .where(eq(schema.conversations.id, conv.id))
    .returning({ seq: schema.conversations.lastSeq });
  const [reply] = await tx
    .insert(schema.messages)
    .values({ organizationId: conv.organizationId, conversationId: conv.id, seq: c!.seq, authorId: other, kind: "text", body, mentions: [], mentionAll: false, data: { autoReply: true, oooUntil: st.oooUntil.toISOString() } })
    .returning();
  const { toPayloads } = await import("../chat/core");
  const [payload] = await toPayloads(tx, [reply!]);
  fx.emits.push({ rooms: members.map((m) => rooms.user(m.userId)), event: RealtimeEvent.ChatMessage, payload });
  return reply!;
}
