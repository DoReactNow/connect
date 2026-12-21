/**
 * Chat actions shared by the web app and the worker. Database only; side effects (pushes, live events, link
 * previews) are collected in ChatEffects and run by the caller. Call inside withOrg(orgId, …) for user actions.
 */
import { and, asc, count, desc, eq, gt, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import { convRoom, RealtimeEvent, rooms, type ChatMessagePayload } from "@connect/shared";
import * as schema from "../schema/index";
import type { ConversationKind } from "../schema/chat";
import type { Tx } from "../leads/core";
import { createNotification } from "../leads/core";
import { isOnShift } from "../leads/shift";
import { clipText, firstUrl, normalizeChannelName, parseMentions, plainText, teamIdsIn } from "./text";
import { queueOutgoing } from "../integrations/outbox";
import { isPlatformOwnerUser } from "../platform";
import { isAdminRole } from "../roles";
import { assertNotBlocked, blockersOf, notBlockedBy } from "./blocks";
import { cleanText } from "@connect/shared/moderation";

export type Conversation = typeof schema.conversations.$inferSelect;
export type Message = typeof schema.messages.$inferSelect;
export type NotificationPrefs = typeof schema.notificationPrefs.$inferSelect;

export interface ChatEffects {
  notifications: string[];
  emits: { rooms: string[]; event: string; payload: unknown }[];
  unfurl: string[]; // message ids with a link to preview
}
export const newChatEffects = (): ChatEffects => ({ notifications: [], emits: [], unfurl: [] });

export class ChatError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export const MAX_MESSAGE_LENGTH = 8000;
/** A custom emoji in text or as a reaction: ":name:" (name = 2–32 of a-z 0-9 _ -). */
export const CUSTOM_EMOJI_TOKEN = /^:[a-z0-9_-]{2,32}:$/;
export const dmKeyOf = (ids: string[]) => [...new Set(ids)].sort().join(":");
export const conversationUrl = (id: string, messageId?: string) => `/chat/${id}${messageId ? `?m=${messageId}` : ""}`;

// ---------- reading ----------

export async function memberIdsOf(tx: Tx, conversationId: string): Promise<string[]> {
  const rows = await tx.select({ userId: schema.conversationMembers.userId }).from(schema.conversationMembers).where(eq(schema.conversationMembers.conversationId, conversationId));
  return rows.map((r) => r.userId);
}

export async function getMembership(tx: Tx, conversationId: string, userId: string) {
  return (
    (await tx.query.conversationMembers.findFirst({
      where: and(eq(schema.conversationMembers.conversationId, conversationId), eq(schema.conversationMembers.userId, userId)),
    })) ?? null
  );
}

/** The conversation if this person may read it: a member, or any org member for a public channel. */
export async function readableConversation(tx: Tx, conversationId: string, userId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(conversationId)) return null;
  const conv = await tx.query.conversations.findFirst({ where: eq(schema.conversations.id, conversationId) });
  if (!conv) return null;
  const member = await getMembership(tx, conv.id, userId);
  if (!member && conv.kind !== "channel") return null;
  // Guests and clients can't read or join public channels they weren't added to
  if (!member && (await (await import("../people/external")).isRestrictedMember(tx, conv.organizationId, userId))) return null;
  return { conv, member };
}

export async function requireMember(tx: Tx, conversationId: string, userId: string) {
  const r = await readableConversation(tx, conversationId, userId);
  if (!r) throw new ChatError("Conversation not found", 404);
  if (!r.member) throw new ChatError("Join the channel first", 403);
  if (r.conv.archivedAt) throw new ChatError("This channel is archived", 409);
  return r as { conv: Conversation; member: NonNullable<typeof r.member> };
}

export async function toPayloads(tx: Tx, rows: Message[]): Promise<ChatMessagePayload[]> {
  if (!rows.length) return [];
  const ids = rows.map((m) => m.id);
  const roots = rows.filter((m) => m.replyCount > 0).map((m) => m.id);
  const [rx, att, pinned, repliers] = await Promise.all([
    tx.select().from(schema.reactions).where(inArray(schema.reactions.messageId, ids)).orderBy(asc(schema.reactions.createdAt)),
    tx.select().from(schema.attachments).where(inArray(schema.attachments.messageId, ids)).orderBy(asc(schema.attachments.createdAt)),
    tx.select({ messageId: schema.pins.messageId }).from(schema.pins).where(inArray(schema.pins.messageId, ids)),
    // Thread summary avatars: the latest distinct repliers of each root
    roots.length
      ? tx
          .select({ rootId: schema.messages.threadRootId, authorId: schema.messages.authorId, last: sql<string>`max(${schema.messages.createdAt})` })
          .from(schema.messages)
          .where(and(inArray(schema.messages.threadRootId, roots), isNull(schema.messages.deletedAt)))
          .groupBy(schema.messages.threadRootId, schema.messages.authorId)
          .orderBy(desc(sql`max(${schema.messages.createdAt})`))
      : Promise.resolve([] as { rootId: string | null; authorId: string | null; last: string }[]),
  ]);
  const pinnedSet = new Set(pinned.map((p) => p.messageId));
  const polls = await pollSummaries(tx, rows);
  return rows.map((m) => {
    const byEmoji = new Map<string, string[]>();
    for (const r of rx) if (r.messageId === m.id) byEmoji.set(r.emoji, [...(byEmoji.get(r.emoji) ?? []), r.userId]);
    const deleted = Boolean(m.deletedAt);
    return {
      id: m.id,
      conversationId: m.conversationId,
      seq: m.seq,
      authorId: m.authorId,
      kind: m.kind,
      body: deleted ? "" : m.body,
      threadRootId: m.threadRootId,
      replyCount: m.replyCount,
      lastReplyAt: m.lastReplyAt?.toISOString() ?? null,
      editedAt: m.editedAt?.toISOString() ?? null,
      deletedAt: m.deletedAt?.toISOString() ?? null,
      createdAt: m.createdAt.toISOString(),
      clientId: m.clientId,
      data: deleted ? null : polls.has(m.id) ? { ...(m.data ?? {}), poll: polls.get(m.id) } : (m.data ?? null),
      reactions: deleted ? [] : [...byEmoji].map(([emoji, userIds]) => ({ emoji, userIds })),
      attachments: deleted
        ? []
        : att.filter((a) => a.messageId === m.id).map((a) => ({ id: a.id, name: a.name, mime: a.mime, size: a.size, width: a.width, height: a.height })),
      pinned: pinnedSet.has(m.id),
      ...(m.replyCount > 0 ? { replierIds: repliers.filter((r) => r.rootId === m.id && r.authorId).slice(0, 3).map((r) => r.authorId!) } : {}),
    };
  });
}

/** What every viewer sees of a poll (inside the poll message's data.poll). Voters only when the poll isn't anonymous. */
export type PollSummary = {
  id: string;
  question: string;
  options: { id: string; text: string; count: number; voters?: string[] }[];
  multiple: boolean;
  anonymous: boolean;
  closesAt: string | null;
  closedAt: string | null;
  createdBy: string | null;
  /** People who voted (each counted once, even with several answers) */
  voters: number;
};

/** Poll cards (kind "card", data.type "poll"): results for each, keyed by message id. One query for polls, one for votes. */
async function pollSummaries(tx: Tx, rows: Message[]): Promise<Map<string, PollSummary>> {
  const out = new Map<string, PollSummary>();
  const ids = rows
    .filter((m) => m.kind === "card" && !m.deletedAt && (m.data as { type?: string } | null)?.type === "poll")
    .map((m) => String((m.data as { pollId?: string }).pollId ?? ""))
    .filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  if (!ids.length) return out;
  const [ps, votes] = await Promise.all([
    tx.select().from(schema.polls).where(inArray(schema.polls.id, ids)),
    tx.select({ pollId: schema.pollVotes.pollId, userId: schema.pollVotes.userId, optionId: schema.pollVotes.optionId }).from(schema.pollVotes).where(inArray(schema.pollVotes.pollId, ids)).orderBy(asc(schema.pollVotes.createdAt)),
  ]);
  for (const p of ps) {
    if (!p.messageId) continue;
    const mine = votes.filter((v) => v.pollId === p.id);
    const closed = p.closedAt ?? (p.closesAt && p.closesAt.getTime() <= Date.now() ? p.closesAt : null);
    out.set(p.messageId, {
      id: p.id,
      question: p.question,
      options: p.options.map((o) => {
        const who = mine.filter((v) => v.optionId === o.id).map((v) => v.userId);
        return { id: o.id, text: o.text, count: who.length, ...(p.anonymous ? {} : { voters: who }) };
      }),
      multiple: p.multiple,
      anonymous: p.anonymous,
      closesAt: p.closesAt?.toISOString() ?? null,
      closedAt: closed?.toISOString() ?? null,
      createdBy: p.createdBy,
      voters: new Set(mine.map((v) => v.userId)).size,
    });
  }
  return out;
}

/** Top-level messages, newest page first returned oldest→newest. */
export async function loadMessages(tx: Tx, conversationId: string, opts: { beforeSeq?: number; afterSeq?: number; limit?: number } = {}) {
  const limit = Math.min(opts.limit ?? 50, 200);
  const where = and(
    eq(schema.messages.conversationId, conversationId),
    isNull(schema.messages.threadRootId),
    opts.beforeSeq ? lt(schema.messages.seq, opts.beforeSeq) : undefined,
    opts.afterSeq ? gt(schema.messages.seq, opts.afterSeq) : undefined,
  );
  const rows = opts.afterSeq
    ? await tx.select().from(schema.messages).where(where).orderBy(asc(schema.messages.seq)).limit(limit)
    : (await tx.select().from(schema.messages).where(where).orderBy(desc(schema.messages.seq)).limit(limit)).reverse();
  return toPayloads(tx, rows);
}

/**
 * Catch-up for edits and deletes: top-level messages edited or deleted after `since` (oldest change first, max 200).
 * New messages come from loadMessages({ afterSeq }); reactions aren't covered (they carry no time).
 */
export async function loadChangedMessages(tx: Tx, conversationId: string, since: Date, limit = 200) {
  const rows = await tx
    .select()
    .from(schema.messages)
    .where(
      and(
        eq(schema.messages.conversationId, conversationId),
        isNull(schema.messages.threadRootId),
        or(gt(schema.messages.editedAt, since), gt(schema.messages.deletedAt, since)),
      ),
    )
    .orderBy(asc(sql`greatest(${schema.messages.editedAt}, ${schema.messages.deletedAt})`))
    .limit(Math.min(limit, 200));
  return toPayloads(tx, rows);
}

export async function loadThread(tx: Tx, rootId: string) {
  const root = await tx.query.messages.findFirst({ where: eq(schema.messages.id, rootId) });
  if (!root) return null;
  const replies = await tx.select().from(schema.messages).where(eq(schema.messages.threadRootId, rootId)).orderBy(asc(schema.messages.createdAt)).limit(500);
  const [r, ...rest] = await toPayloads(tx, [root, ...replies]);
  return { root: r!, replies: rest };
}

// ---------- conversations ----------

async function chatSettings(tx: Tx, organizationId: string) {
  const row = await tx.query.chatSettings.findFirst({ where: eq(schema.chatSettings.organizationId, organizationId) });
  return row ?? { organizationId, whoCanCreateChannels: "everyone", updatedAt: new Date() };
}

async function addMembers(tx: Tx, conv: Conversation, userIds: string[], role: "admin" | "member" = "member") {
  if (!userIds.length) return;
  // only people who belong to the organisation (not guests for public channels — guests join by invite)
  const valid = await tx
    .select({ userId: schema.members.userId })
    .from(schema.members)
    .where(and(eq(schema.members.organizationId, conv.organizationId), inArray(schema.members.userId, userIds)));
  if (!valid.length) return;
  await tx
    .insert(schema.conversationMembers)
    .values(valid.map((v) => ({ organizationId: conv.organizationId, conversationId: conv.id, userId: v.userId, role, lastReadSeq: conv.lastSeq })))
    .onConflictDoNothing();
}

export async function createChannel(
  tx: Tx,
  fx: ChatEffects,
  input: { organizationId: string; createdBy: string; creatorRole: string; name: string; kind: "channel" | "private"; topic?: string | null; memberIds?: string[]; isDefault?: boolean },
) {
  const settings = await chatSettings(tx, input.organizationId);
  if (settings.whoCanCreateChannels === "admins" && !["owner", "admin"].includes(input.creatorRole)) throw new ChatError("Only admins can create channels in this organisation", 403);
  if (input.creatorRole === "guest") throw new ChatError("Guests can't create channels", 403);
  const name = normalizeChannelName(input.name);
  if (!name) throw new ChatError("Channel names use 2–40 letters, numbers or dashes, and no offensive words");
  const exists = await tx.query.conversations.findFirst({
    where: and(eq(schema.conversations.organizationId, input.organizationId), eq(schema.conversations.name, name), inArray(schema.conversations.kind, ["channel", "private"])),
  });
  if (exists) throw new ChatError(`#${name} already exists${exists.archivedAt ? " (archived)" : ""}`, 409);
  const [conv] = await tx
    .insert(schema.conversations)
    .values({ organizationId: input.organizationId, kind: input.kind, name, topic: cleanText(input.topic?.slice(0, 250) ?? "") || null, createdBy: input.createdBy, isDefault: Boolean(input.isDefault) && input.kind === "channel" })
    .returning();
  await addMembers(tx, conv!, [input.createdBy], "admin");
  await addMembers(tx, conv!, (input.memberIds ?? []).filter((u) => u !== input.createdBy));
  if (conv!.isDefault)
    await addMembers(
      tx,
      conv!,
      (await tx.select({ userId: schema.members.userId }).from(schema.members).where(and(eq(schema.members.organizationId, input.organizationId), ne(schema.members.role, "guest"), eq(schema.members.external, false)))).map((m) => m.userId),
    );
  await systemMessage(tx, fx, conv!, input.createdBy, { event: "created" });
  await emitConversation(tx, fx, conv!.id);
  return conv!;
}

/** Find or create the DM (2 people) or group (3–9) for exactly these people. */
export async function openDirect(tx: Tx, fx: ChatEffects, organizationId: string, me: string, others: string[]) {
  const ids = [...new Set([me, ...others])];
  if (ids.length < 1 || ids.length > 9) throw new ChatError("Pick 1 to 8 people");
  const valid = await tx.select({ userId: schema.members.userId }).from(schema.members).where(and(eq(schema.members.organizationId, organizationId), inArray(schema.members.userId, ids)));
  if (valid.length !== ids.length) throw new ChatError("Someone isn't in this organisation", 404);
  const key = dmKeyOf(ids);
  const existing = await tx.query.conversations.findFirst({ where: and(eq(schema.conversations.organizationId, organizationId), eq(schema.conversations.dmKey, key)) });
  if (existing) return existing;
  if (ids.length === 2) await assertNotBlocked(tx, organizationId, me, ids.find((u) => u !== me));
  const [conv] = await tx
    .insert(schema.conversations)
    .values({ organizationId, kind: ids.length <= 2 ? "dm" : "group", dmKey: key, createdBy: me })
    .returning();
  await addMembers(tx, conv!, ids);
  await emitConversation(tx, fx, conv!.id);
  return conv!;
}

export async function joinChannel(tx: Tx, fx: ChatEffects, conversationId: string, userId: string) {
  const r = await readableConversation(tx, conversationId, userId);
  if (!r || r.conv.kind !== "channel") throw new ChatError("Channel not found", 404);
  if (r.conv.archivedAt) throw new ChatError("This channel is archived", 409);
  if (r.member) return r.conv;
  await addMembers(tx, r.conv, [userId]);
  await systemMessage(tx, fx, r.conv, userId, { event: "joined" });
  await emitConversation(tx, fx, r.conv.id, [userId]);
  return r.conv;
}

export async function leaveConversation(tx: Tx, fx: ChatEffects, conversationId: string, userId: string) {
  const { conv } = await requireMember(tx, conversationId, userId);
  if (conv.kind === "dm") throw new ChatError("You can't leave a direct message");
  if (conv.isDefault) throw new ChatError("Everyone stays in default channels");
  if ((conv.kind === "channel" || conv.kind === "private") && (await isPlatformOwnerUser(tx, userId))) throw new ChatError("As JD Connect’s platform owner you stay in every channel");
  const before = await memberIdsOf(tx, conv.id);
  await tx.delete(schema.conversationMembers).where(and(eq(schema.conversationMembers.conversationId, conv.id), eq(schema.conversationMembers.userId, userId)));
  await systemMessage(tx, fx, conv, userId, { event: "left" }, before);
  await emitConversation(tx, fx, conv.id, before);
}

/** Add active org members to a group, public channel, or private channel (channel/org admins only for private). */
export async function addConversationMembers(
  tx: Tx,
  fx: ChatEffects,
  input: { organizationId: string; conversationId: string; actorId: string; actorOrgRole: string; userIds: string[] },
): Promise<string[]> {
  const conv = await tx.query.conversations.findFirst({ where: eq(schema.conversations.id, input.conversationId) });
  if (!conv || conv.kind === "dm") throw new ChatError("Conversation not found", 404);
  const me = await tx.query.conversationMembers.findFirst({
    where: and(eq(schema.conversationMembers.conversationId, conv.id), eq(schema.conversationMembers.userId, input.actorId)),
  });
  if (!me) throw new ChatError("Join first", 403);
  if (conv.kind === "private" && me.role !== "admin" && !isAdminRole(input.actorOrgRole)) {
    throw new ChatError("Only channel admins can add people to a private channel", 403);
  }
  const uniqueIds = [...new Set(input.userIds.filter((x) => typeof x === "string" && x.length > 0))].slice(0, 50);
  if (!uniqueIds.length) return [];
  const valid = await tx
    .select({ userId: schema.members.userId })
    .from(schema.members)
    .where(and(eq(schema.members.organizationId, input.organizationId), inArray(schema.members.userId, uniqueIds), isNull(schema.members.deactivatedAt)));
  const ok = valid.map((v) => v.userId);
  if (!ok.length) return [];
  const added = await tx
    .insert(schema.conversationMembers)
    .values(ok.map((userId) => ({ organizationId: input.organizationId, conversationId: conv.id, userId, lastReadSeq: Math.max(0, conv.lastSeq - 20) })))
    .onConflictDoNothing()
    .returning({ userId: schema.conversationMembers.userId });
  const addedIds = added.map((a) => a.userId);
  if (addedIds.length) await systemMessage(tx, fx, conv, input.actorId, { event: "added", userIds: addedIds });
  await emitConversation(tx, fx, conv.id);
  return addedIds;
}

/**
 * Delete a channel, private channel or group chat for everyone (2026-11-26, Amit) — messages, files, pins,
 * bookmarks and polls go with it; tasks and projects that pointed at it stay (their link is cleared).
 * Who: organisation owners/admins; a channel's own admins; for a group chat, the person who started it.
 * Not direct messages and not default channels (#general…) — archive those instead.
 */
export async function deleteConversation(tx: Tx, fx: ChatEffects, conversationId: string, actor: { userId: string; orgRole: string }) {
  const conv = await tx.query.conversations.findFirst({ where: eq(schema.conversations.id, conversationId) });
  if (!conv || conv.kind === "dm") throw new ChatError("Conversation not found", 404);
  if (conv.isDefault) throw new ChatError("Default channels can't be deleted — untick “Default channel” first, or archive it", 409);
  const orgAdmin = actor.orgRole === "owner" || actor.orgRole === "admin";
  if (!orgAdmin) {
    const me = await tx.query.conversationMembers.findFirst({ where: and(eq(schema.conversationMembers.conversationId, conv.id), eq(schema.conversationMembers.userId, actor.userId)) });
    const allowed = conv.kind === "group" ? conv.createdBy === actor.userId && Boolean(me) : me?.role === "admin";
    if (!allowed) throw new ChatError(conv.kind === "group" ? "Only the person who started this group or an admin can delete it" : "Only channel admins and organisation admins can delete a channel", 403);
  }
  const before = await memberIdsOf(tx, conv.id);
  // Notifications that link to it would open a missing chat
  await tx.delete(schema.notifications).where(and(eq(schema.notifications.organizationId, conv.organizationId), sql`${schema.notifications.url} like ${`/chat/${conv.id}%`}`));
  await tx.delete(schema.conversations).where(eq(schema.conversations.id, conv.id));
  if (before.length) fx.emits.push({ rooms: before.map(rooms.user), event: RealtimeEvent.ChatConversation, payload: { conversationId: conv.id, deleted: true } });
  return { name: conv.name, kind: conv.kind, organizationId: conv.organizationId, members: before.length };
}

/** Everyone in the org is in the default channels (#general, #sales…). Cheap to call on every chat visit. */
export async function ensureDefaultChannels(tx: Tx, organizationId: string, userId: string) {
  // Guests and clients only see the channels they're added to (R2-6)
  if (await (await import("../people/external")).isRestrictedMember(tx, organizationId, userId)) return;
  const defaults = await tx
    .select()
    .from(schema.conversations)
    .where(and(eq(schema.conversations.organizationId, organizationId), eq(schema.conversations.isDefault, true), isNull(schema.conversations.archivedAt)));
  // Connect's platform owner is in every channel, public and private (R3-6) — never other people's DMs or groups
  const everyChannel = (await isPlatformOwnerUser(tx, userId))
    ? await tx
        .select()
        .from(schema.conversations)
        .where(and(eq(schema.conversations.organizationId, organizationId), inArray(schema.conversations.kind, ["channel", "private"]), isNull(schema.conversations.archivedAt)))
    : [];
  for (const c of [...defaults, ...everyChannel.filter((x) => !defaults.some((d) => d.id === x.id))]) {
    await tx
      .insert(schema.conversationMembers)
      .values({ organizationId, conversationId: c.id, userId, lastReadSeq: Math.max(0, c.lastSeq - 20) })
      .onConflictDoNothing();
  }
}

/** Tell members' sidebars a conversation changed. */
export async function emitConversation(tx: Tx, fx: ChatEffects, conversationId: string, extraUserIds: string[] = []) {
  const ids = new Set([...(await memberIdsOf(tx, conversationId)), ...extraUserIds]);
  if (ids.size) fx.emits.push({ rooms: [...ids].map(rooms.user), event: RealtimeEvent.ChatConversation, payload: { conversationId } });
}

// ---------- messages ----------

async function nextSeq(tx: Tx, conversationId: string): Promise<number> {
  const [r] = await tx
    .update(schema.conversations)
    .set({ lastSeq: sql`${schema.conversations.lastSeq} + 1`, lastMessageAt: new Date() })
    .where(eq(schema.conversations.id, conversationId))
    .returning({ seq: schema.conversations.lastSeq });
  return r!.seq;
}

/** A card message (e.g. a task card) posted by a person into a conversation. */
export async function postCard(tx: Tx, fx: ChatEffects, conversationId: string, authorId: string, data: Record<string, unknown>) {
  const { conv } = await requireMember(tx, conversationId, authorId);
  const seq = await nextSeq(tx, conv.id);
  const [m] = await tx.insert(schema.messages).values({ organizationId: conv.organizationId, conversationId: conv.id, seq, authorId, kind: "card", body: "", data }).returning();
  const [p] = await toPayloads(tx, [m!]);
  fx.emits.push({ rooms: (await memberIdsOf(tx, conv.id)).map(rooms.user), event: RealtimeEvent.ChatMessage, payload: p });
  return m!;
}

export async function systemMessage(tx: Tx, fx: ChatEffects, conv: Conversation, actorId: string | null, data: Record<string, unknown>, notifyIds?: string[]) {
  const seq = await nextSeq(tx, conv.id);
  const [m] = await tx.insert(schema.messages).values({ organizationId: conv.organizationId, conversationId: conv.id, seq, authorId: actorId, kind: "system", body: "", data }).returning();
  const [p] = await toPayloads(tx, [m!]);
  const ids = notifyIds ?? (await memberIdsOf(tx, conv.id));
  fx.emits.push({ rooms: ids.map(rooms.user), event: RealtimeEvent.ChatMessage, payload: p });
  return m!;
}

async function prefsFor(tx: Tx, organizationId: string, userIds: string[]) {
  if (!userIds.length) return new Map<string, NotificationPrefs>();
  const rows = await tx.select().from(schema.notificationPrefs).where(and(eq(schema.notificationPrefs.organizationId, organizationId), inArray(schema.notificationPrefs.userId, userIds)));
  return new Map(rows.map((r) => [r.userId, r]));
}

const DEFAULT_PREFS = { dms: true, mentions: true, threadReplies: true, allChannelMessages: false, keywords: [] as string[] };

export function inDnd(p: Pick<NotificationPrefs, "dndEnabled" | "dndStart" | "dndEnd" | "dndDays" | "timezone"> | null | undefined, now = new Date()) {
  if (!p?.dndEnabled) return false;
  return isOnShift({ timezone: p.timezone, shiftStart: p.dndStart, shiftEnd: p.dndEnd, shiftDays: p.dndDays }, now);
}

async function names(tx: Tx, ids: string[]) {
  if (!ids.length) return new Map<string, string>();
  const rows = await tx.select({ id: schema.users.id, name: schema.users.name, email: schema.users.email }).from(schema.users).where(inArray(schema.users.id, ids));
  return new Map(rows.map((r) => [r.id, r.name || r.email]));
}

export async function sendMessage(
  tx: Tx,
  fx: ChatEffects,
  input: {
    conversationId: string;
    authorId: string;
    body: string;
    threadRootId?: string | null;
    attachmentIds?: string[];
    clientId?: string | null;
    /** Quoted reply: a message in the same conversation (shown above the text). */
    quoteId?: string | null;
    /** Thread reply that is also posted to the conversation ("Also send to #channel"). */
    alsoToChannel?: boolean;
    /** Internal: the channel copy of a thread reply. */
    alsoFrom?: { rootId: string; replyId: string } | null;
    /** Internal: forwardMessage — the original shown inside the new message. */
    forward?: Forwarded | null;
  },
): Promise<ChatMessagePayload> {
  const { conv } = await requireMember(tx, input.conversationId, input.authorId);
  const body = cleanText(input.body.replace(/\r\n/g, "\n").replace(/\s+$/g, "").replace(/^\n+/, "")); // offensive words hidden (App Store 1.2)
  const attachmentIds = [...new Set(input.attachmentIds ?? [])].slice(0, 10);
  if (!body && !attachmentIds.length && !input.forward) throw new ChatError("Write a message or attach a file");
  if (body.length > MAX_MESSAGE_LENGTH) throw new ChatError(`Messages can be up to ${MAX_MESSAGE_LENGTH} characters`);

  if (input.clientId) {
    // The phone may send the same message over two connections at once (weak signal): one at a time, so the second
    // finds the first instead of posting it again
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`${conv.id}:${input.clientId.slice(0, 64)}`}, 0))`);
    const dup = await tx.query.messages.findFirst({ where: and(eq(schema.messages.conversationId, conv.id), eq(schema.messages.clientId, input.clientId.slice(0, 64))) });
    if (dup) return (await toPayloads(tx, [dup]))[0]!;
  }

  let root: Message | undefined;
  if (input.threadRootId) {
    root = await tx.query.messages.findFirst({ where: and(eq(schema.messages.id, input.threadRootId), eq(schema.messages.conversationId, conv.id)) });
    if (!root || root.threadRootId) throw new ChatError("Thread not found", 404);
  }

  let data: Record<string, unknown> | null = null;
  if (input.quoteId && /^[0-9a-f-]{36}$/i.test(input.quoteId)) {
    const q = await tx.query.messages.findFirst({ where: and(eq(schema.messages.id, input.quoteId), eq(schema.messages.conversationId, conv.id)) });
    if (q && !q.deletedAt && (q.kind === "text" || q.kind === "card")) {
      let quoteText = q.body.replace(/```[\s\S]*?```/g, "[code]").replace(/\s+/g, " ").trim();
      if (!quoteText && q.kind === "text") {
        const atts = await tx.query.attachments.findMany({ where: eq(schema.attachments.messageId, q.id), columns: { name: true } });
        if (atts.length) quoteText = `📎 ${atts.map((a) => a.name).join(", ")}`;
      } else if (!quoteText && q.kind === "card") {
        const d = q.data as Record<string, unknown> | null;
        if (d?.type === "task") quoteText = [d.key, d.title].filter((v): v is string => typeof v === "string" && v.length > 0).join(" · ");
        else if (d?.type === "poll" && typeof d.question === "string") quoteText = d.question;
      }
      data = { quote: { id: q.id, authorId: q.authorId, text: clipText(quoteText, 200) } };
    }
  }
  if (input.alsoFrom) data = { ...(data ?? {}), alsoFrom: input.alsoFrom };

  const memberIds = await memberIdsOf(tx, conv.id);
  if (conv.kind === "dm") await assertNotBlocked(tx, conv.organizationId, input.authorId, memberIds.find((u) => u !== input.authorId));
  const { mentions, mentionAll } = parseMentions(body, new Set(memberIds));
  // @group (a Team): everyone in that team who is in this conversation counts as mentioned
  for (const id of await teamMentionUserIds(tx, conv.organizationId, body, memberIds)) if (id !== input.authorId && !mentions.includes(id)) mentions.push(id);
  if (input.forward) data = { ...(data ?? {}), forwarded: input.forward };
  const seq = await nextSeq(tx, conv.id);
  const [msg] = await tx
    .insert(schema.messages)
    .values({
      organizationId: conv.organizationId,
      conversationId: conv.id,
      seq,
      authorId: input.authorId,
      kind: "text",
      body,
      clientId: input.clientId?.slice(0, 64) ?? null,
      threadRootId: root?.id ?? null,
      mentions,
      mentionAll: mentionAll && conv.kind !== "dm",
      data,
    })
    .returning();

  // Sent: my draft for this box (conversation or thread) is done (message_drafts)
  await tx.delete(schema.messageDrafts).where(and(eq(schema.messageDrafts.organizationId, conv.organizationId), eq(schema.messageDrafts.userId, input.authorId), eq(schema.messageDrafts.target, root ? `${conv.id}:${root.id}` : conv.id)));

  if (attachmentIds.length) {
    const updated = await tx
      .update(schema.attachments)
      .set({ messageId: msg!.id })
      .where(and(inArray(schema.attachments.id, attachmentIds), eq(schema.attachments.conversationId, conv.id), eq(schema.attachments.uploaderId, input.authorId), isNull(schema.attachments.messageId)))
      .returning({ id: schema.attachments.id });
    if (updated.length !== attachmentIds.length) throw new ChatError("A file is missing — upload it again", 409);
  }

  // Threads: counters + followers
  let followers: string[] = [];
  if (root) {
    await tx.update(schema.messages).set({ replyCount: sql`${schema.messages.replyCount} + 1`, lastReplyAt: msg!.createdAt }).where(eq(schema.messages.id, root.id));
    const follow = [input.authorId, ...(root.authorId ? [root.authorId] : []), ...mentions];
    await tx
      .insert(schema.threadFollows)
      .values([...new Set(follow)].map((userId) => ({ organizationId: conv.organizationId, rootId: root!.id, userId })))
      .onConflictDoNothing();
    followers = (await tx.select({ userId: schema.threadFollows.userId }).from(schema.threadFollows).where(eq(schema.threadFollows.rootId, root.id))).map((f) => f.userId);
  }

  // The sender has read their own message
  if (!root) await tx.update(schema.conversationMembers).set({ lastReadSeq: seq }).where(and(eq(schema.conversationMembers.conversationId, conv.id), eq(schema.conversationMembers.userId, input.authorId)));

  const [payload] = await toPayloads(tx, [msg!]);
  fx.emits.push({ rooms: memberIds.map(rooms.user), event: RealtimeEvent.ChatMessage, payload });
  if (root) {
    const [rootPayload] = await toPayloads(tx, [(await tx.query.messages.findFirst({ where: eq(schema.messages.id, root.id) }))!]);
    fx.emits.push({ rooms: memberIds.map(rooms.user), event: RealtimeEvent.ChatMessage, payload: rootPayload });
  }
  if (firstUrl(body)) fx.unfurl.push(msg!.id);

  await notifyForMessage(tx, fx, { conv, msg: msg!, memberIds, followers, mentions, mentionAll: msg!.mentionAll });
  // Out of office: one automatic reply per DM per day from someone who is away (people/ooo.ts)
  if (conv.kind === "dm" && !root) await (await import("../people/ooo")).maybeAutoReplyOOO(tx, fx, conv, msg!);
  // Outgoing webhooks (Settings → Integrations): top-level messages in public channels only
  if (conv.kind === "channel" && !root) {
    const author = (await names(tx, [input.authorId])).get(input.authorId) ?? "Someone";
    await queueOutgoing(tx, conv.organizationId, "message.posted", { channel: { id: conv.id, name: conv.name }, message: { id: msg!.id, text: msg!.body, createdAt: msg!.createdAt.toISOString() }, author: { id: input.authorId, name: author } }, { conversationId: conv.id });
  }
  // "Also send to #channel": a copy of the reply in the conversation, linked back to the thread
  if (root && input.alsoToChannel && body) {
    await sendMessage(tx, fx, { conversationId: conv.id, authorId: input.authorId, body, alsoFrom: { rootId: root.id, replyId: msg!.id } });
  }
  return payload!;
}

async function notifyForMessage(
  tx: Tx,
  fx: ChatEffects,
  a: { conv: Conversation; msg: Message; memberIds: string[]; followers: string[]; mentions: string[]; mentionAll: boolean },
) {
  const blockers = await blockersOf(tx, a.conv.organizationId, a.msg.authorId); // people who blocked the author
  const recipients = a.memberIds.filter((u) => u !== a.msg.authorId && !blockers.has(u));
  if (!recipients.length) return;
  const [prefs, memberRows] = await Promise.all([
    prefsFor(tx, a.conv.organizationId, recipients),
    tx.select().from(schema.conversationMembers).where(and(eq(schema.conversationMembers.conversationId, a.conv.id), inArray(schema.conversationMembers.userId, recipients))),
  ]);
  const muted = new Set(memberRows.filter((m) => m.muted).map((m) => m.userId));
  const nameMap = await names(tx, [...new Set([a.msg.authorId!, ...a.mentions])].filter(Boolean));
  const bot = (a.msg.data as { bot?: { name?: string } } | null)?.bot?.name;
  const author = bot ?? nameMap.get(a.msg.authorId!) ?? "Someone";
  const text = clipText(plainText(a.msg.body, nameMap) || "Sent a file", 180);
  const where = a.conv.kind === "channel" || a.conv.kind === "private" ? `#${a.conv.name}` : a.conv.kind === "group" ? "your group" : "a direct message";
  const lower = a.msg.body.toLowerCase();

  for (const uid of recipients) {
    const p = prefs.get(uid) ?? DEFAULT_PREFS;
    const direct = a.mentions.includes(uid);
    let reason: { kind: string; title: string; priority: "normal" | "high" } | null = null;
    if (direct && p.mentions) reason = { kind: "chat.mention", title: `${author} mentioned you in ${where}`, priority: "high" };
    else if (muted.has(uid)) reason = null;
    else if ((a.conv.kind === "dm" || a.conv.kind === "group") && p.dms && !a.msg.threadRootId) reason = { kind: "chat.dm", title: a.conv.kind === "dm" ? `${author}` : `${author} in your group`, priority: "high" };
    else if (a.mentionAll && p.mentions) reason = { kind: "chat.mention", title: `${author} notified everyone in ${where}`, priority: "normal" };
    else if (a.msg.threadRootId && a.followers.includes(uid) && p.threadReplies) reason = { kind: "chat.thread", title: `${author} replied in a thread in ${where}`, priority: "normal" };
    else if (p.keywords.some((k) => k && new RegExp(`(^|\\W)${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\W|$)`, "i").test(lower))) reason = { kind: "chat.keyword", title: `Keyword in ${where} · ${author}`, priority: "normal" };
    else if (p.allChannelMessages && !a.msg.threadRootId) reason = { kind: "chat.message", title: `${author} in ${where}`, priority: "normal" };
    if (!reason) continue;
    fx.notifications.push(
      await createNotification(tx, {
        organizationId: a.conv.organizationId,
        userId: uid,
        actorId: a.msg.authorId, // who wrote it (the link points at the thread's first message, whose author may differ)
        kind: reason.kind,
        priority: reason.priority,
        title: reason.title,
        body: text,
        url: conversationUrl(a.conv.id, a.msg.threadRootId ?? a.msg.id),
      }),
    );
  }
}

export async function editMessage(tx: Tx, fx: ChatEffects, messageId: string, userId: string, body: string) {
  const msg = await tx.query.messages.findFirst({ where: eq(schema.messages.id, messageId) });
  if (!msg || msg.deletedAt) throw new ChatError("Message not found", 404);
  if (msg.authorId !== userId || msg.kind !== "text") throw new ChatError("You can only edit your own messages", 403);
  await requireMember(tx, msg.conversationId, userId);
  const clean = cleanText(body.replace(/\r\n/g, "\n").trim());
  const old = (msg.data ?? {}) as Record<string, unknown>;
  // A forward's note may be emptied: the forwarded message itself is still there
  if (!clean && !old.forwarded) throw new ChatError("A message can't be empty — delete it instead");
  if (clean.length > MAX_MESSAGE_LENGTH) throw new ChatError(`Messages can be up to ${MAX_MESSAGE_LENGTH} characters`);
  if (clean === msg.body) return (await toPayloads(tx, [msg]))[0]!;
  const memberIds = await memberIdsOf(tx, msg.conversationId);
  const { mentions, mentionAll } = parseMentions(clean, new Set(memberIds));
  // Keep the quote / thread link / forwarded original; drop the old link preview (the worker re-reads the new text)
  const kept = Object.fromEntries(Object.entries(old).filter(([k]) => k === "quote" || k === "alsoFrom" || k === "forwarded"));
  // Edit history ("edited" → see what changed): the text as it was before this edit
  await tx.insert(schema.messageEdits).values({ organizationId: msg.organizationId, messageId: msg.id, body: msg.body, editedBy: userId });
  const [m] = await tx.update(schema.messages).set({ body: clean, mentions, mentionAll, editedAt: new Date(), data: Object.keys(kept).length ? kept : null }).where(eq(schema.messages.id, msg.id)).returning();
  const [p] = await toPayloads(tx, [m!]);
  fx.emits.push({ rooms: memberIds.map(rooms.user), event: RealtimeEvent.ChatMessage, payload: p });
  if (firstUrl(clean)) fx.unfurl.push(m!.id);
  return p!;
}

export async function deleteMessage(tx: Tx, fx: ChatEffects, messageId: string, userId: string, isOrgAdmin: boolean) {
  const msg = await tx.query.messages.findFirst({ where: eq(schema.messages.id, messageId) });
  if (!msg || msg.deletedAt) throw new ChatError("Message not found", 404);
  const r = await readableConversation(tx, msg.conversationId, userId);
  if (!r?.member) throw new ChatError("Message not found", 404);
  if (msg.authorId !== userId && !isOrgAdmin) throw new ChatError("You can only delete your own messages", 403);
  await tx.update(schema.messages).set({ deletedAt: new Date(), body: "", data: null, mentions: [] }).where(eq(schema.messages.id, msg.id));
  await tx.update(schema.attachments).set({ messageId: null }).where(eq(schema.attachments.messageId, msg.id)); // files become unreachable
  await tx.delete(schema.pins).where(eq(schema.pins.messageId, msg.id));
  await tx.delete(schema.messageEdits).where(eq(schema.messageEdits.messageId, msg.id)); // the old versions go with it
  const memberIds = await memberIdsOf(tx, msg.conversationId);
  fx.emits.push({ rooms: memberIds.map(rooms.user), event: RealtimeEvent.ChatMessageDeleted, payload: { id: msg.id, conversationId: msg.conversationId, threadRootId: msg.threadRootId } });
}

export async function toggleReaction(tx: Tx, fx: ChatEffects, messageId: string, userId: string, emoji: string) {
  const custom = CUSTOM_EMOJI_TOKEN.test(emoji);
  if (!emoji || (!custom && (emoji.length > 16 || /\s/.test(emoji)))) throw new ChatError("Unknown reaction");
  const msg = await tx.query.messages.findFirst({ where: eq(schema.messages.id, messageId) });
  if (!msg || msg.deletedAt) throw new ChatError("Message not found", 404);
  await requireMember(tx, msg.conversationId, userId);
  // The team's own emoji (":logo:"): only names that exist in this organisation (removing an old one always works)
  if (custom) {
    const had = await tx.query.reactions.findFirst({ where: and(eq(schema.reactions.messageId, msg.id), eq(schema.reactions.userId, userId), eq(schema.reactions.emoji, emoji)) });
    const known = await tx.query.customEmoji.findFirst({ where: and(eq(schema.customEmoji.organizationId, msg.organizationId), eq(schema.customEmoji.name, emoji.slice(1, -1))) });
    if (!had && !known) throw new ChatError("That emoji was removed", 404);
  }
  const removed = await tx
    .delete(schema.reactions)
    .where(and(eq(schema.reactions.messageId, msg.id), eq(schema.reactions.userId, userId), eq(schema.reactions.emoji, emoji)))
    .returning();
  if (!removed.length) {
    const count = await tx.select({ e: schema.reactions.emoji }).from(schema.reactions).where(eq(schema.reactions.messageId, msg.id)).groupBy(schema.reactions.emoji);
    if (count.length >= 20 && !count.some((c) => c.e === emoji)) throw new ChatError("Too many different reactions on this message");
    await tx.insert(schema.reactions).values({ organizationId: msg.organizationId, messageId: msg.id, userId, emoji });
    await notifyReaction(tx, fx, msg, userId, emoji);
  }
  const [p] = await toPayloads(tx, [msg]);
  const memberIds = await memberIdsOf(tx, msg.conversationId);
  fx.emits.push({ rooms: memberIds.map(rooms.user), event: RealtimeEvent.ChatReactions, payload: { messageId: msg.id, conversationId: msg.conversationId, threadRootId: msg.threadRootId, reactions: p!.reactions } });
  return p!.reactions;
}

/** Same person reacting again to the same message within this window → no second notification. */
export const REACTION_NOTIFY_WINDOW_MS = 10 * 60_000;

/**
 * "{name} reacted {emoji} to your message" — low priority, to the message's author only (never for your own
 * reactions). Settings → Notifications → Reactions turns it off; pushes start off (DEFAULT_PUSH_OFF).
 */
async function notifyReaction(tx: Tx, fx: ChatEffects, msg: Message, reactorId: string, emoji: string) {
  const authorId = msg.authorId;
  if (!authorId || authorId === reactorId || msg.kind === "system") return;
  if (!(await getMembership(tx, msg.conversationId, authorId))) return; // the author left the conversation
  if ((await blockersOf(tx, msg.organizationId, reactorId)).has(authorId)) return;
  const p = (await prefsFor(tx, msg.organizationId, [authorId])).get(authorId);
  if (p && !p.reactions) return;
  const url = conversationUrl(msg.conversationId, msg.threadRootId ?? msg.id);
  const nameMap = await names(tx, [reactorId, ...msg.mentions]);
  const body = clipText(plainText(msg.body, nameMap) || "Sent a file", 180);
  const n = schema.notifications;
  const recent = await tx
    .select({ id: n.id })
    .from(n)
    .where(and(eq(n.userId, authorId), eq(n.kind, "chat.reaction"), eq(n.actorId, reactorId), eq(n.url, url), eq(n.body, body), gt(n.createdAt, new Date(Date.now() - REACTION_NOTIFY_WINDOW_MS))))
    .limit(1);
  if (recent.length) return;
  fx.notifications.push(
    await createNotification(tx, {
      organizationId: msg.organizationId,
      userId: authorId,
      actorId: reactorId,
      kind: "chat.reaction",
      priority: "low",
      title: `${nameMap.get(reactorId) ?? "Someone"} reacted ${emoji} to your message`,
      body,
      url,
    }),
  );
}

export async function setPinned(tx: Tx, fx: ChatEffects, messageId: string, userId: string, pinned: boolean) {
  const msg = await tx.query.messages.findFirst({ where: eq(schema.messages.id, messageId) });
  if (!msg || msg.deletedAt) throw new ChatError("Message not found", 404);
  const { conv } = await requireMember(tx, msg.conversationId, userId);
  if (pinned) await tx.insert(schema.pins).values({ organizationId: conv.organizationId, conversationId: conv.id, messageId: msg.id, pinnedBy: userId }).onConflictDoNothing();
  else await tx.delete(schema.pins).where(and(eq(schema.pins.conversationId, conv.id), eq(schema.pins.messageId, msg.id)));
  const [p] = await toPayloads(tx, [msg]);
  fx.emits.push({ rooms: (await memberIdsOf(tx, conv.id)).map(rooms.user), event: RealtimeEvent.ChatMessage, payload: p });
}

export async function markRead(tx: Tx, fx: ChatEffects, conversationId: string, userId: string, seq: number) {
  const member = await getMembership(tx, conversationId, userId);
  if (!member || seq <= member.lastReadSeq) return;
  const conv = await tx.query.conversations.findFirst({ where: eq(schema.conversations.id, conversationId) });
  const capped = Math.min(seq, conv?.lastSeq ?? seq);
  await tx.update(schema.conversationMembers).set({ lastReadSeq: capped }).where(and(eq(schema.conversationMembers.conversationId, conversationId), eq(schema.conversationMembers.userId, userId)));
  // In-app notifications for this conversation are now read too
  await tx
    .update(schema.notifications)
    .set({ readAt: new Date() })
    .where(and(eq(schema.notifications.userId, userId), isNull(schema.notifications.readAt), sql`${schema.notifications.url} like ${`/chat/${conversationId}%`}`));
  const ids = await memberIdsOf(tx, conversationId);
  fx.emits.push({ rooms: ids.map(rooms.user), event: RealtimeEvent.ChatRead, payload: { conversationId, userId, seq: capped } });
  fx.emits.push({ rooms: [rooms.user(userId)], event: RealtimeEvent.NotificationRead, payload: {} });
}

/**
 * Opening a chat means its notifications have been seen — including ones that add no new message (a reaction to your
 * message, a reminder), which markRead (only moves forward with new messages) doesn't cover. Returns how many changed.
 */
export async function markConversationNotificationsRead(tx: Tx, userId: string, conversationId: string) {
  const rows = await tx
    .update(schema.notifications)
    .set({ readAt: new Date() })
    .where(and(eq(schema.notifications.userId, userId), isNull(schema.notifications.readAt), sql`${schema.notifications.url} like ${`/chat/${conversationId}%`}`))
    .returning({ id: schema.notifications.id });
  return rows.length;
}

/** Thread "Following" toggle (design Thread board). Following again marks it read from now. */
export async function setThreadFollow(tx: Tx, rootId: string, userId: string, follow: boolean) {
  const root = await tx.query.messages.findFirst({ where: eq(schema.messages.id, rootId) });
  if (!root || root.threadRootId) throw new ChatError("Thread not found", 404);
  const r = await readableConversation(tx, root.conversationId, userId);
  if (!r) throw new ChatError("Thread not found", 404);
  if (follow) await tx.insert(schema.threadFollows).values({ organizationId: root.organizationId, rootId: root.id, userId, lastReadAt: new Date() }).onConflictDoNothing();
  else await tx.delete(schema.threadFollows).where(and(eq(schema.threadFollows.rootId, root.id), eq(schema.threadFollows.userId, userId)));
  return follow;
}
export async function isFollowingThread(tx: Tx, rootId: string, userId: string) {
  return Boolean(await tx.query.threadFollows.findFirst({ where: and(eq(schema.threadFollows.rootId, rootId), eq(schema.threadFollows.userId, userId)) }));
}

/**
 * Same number as the app badge: unread direct/group messages + unread mentions in channels (org switcher, rail tile).
 * A mention inside a thread stops counting once that thread has been opened (thread_follows.last_read_at).
 */
export async function unreadBadge(tx: Tx, organizationId: string, userId: string) {
  const rows = await tx.execute<{ n: number }>(sql`
    select coalesce(sum(case when c.kind in ('dm','group') then
        (select count(*) from messages x where x.conversation_id = c.id and x.seq > m.last_read_seq and x.thread_root_id is null
           and x.deleted_at is null and x.kind <> 'system' and (x.author_id is distinct from ${userId}) and ${notBlockedBy(userId, sql`x.author_id`)})
      else
        (select count(*) from messages x where x.conversation_id = c.id and x.seq > m.last_read_seq and x.deleted_at is null
           and (${userId} = any(x.mentions) or x.mention_all) and (x.author_id is distinct from ${userId}) and ${notBlockedBy(userId, sql`x.author_id`)}
           and not exists (select 1 from thread_follows tf where x.thread_root_id is not null and tf.root_id = x.thread_root_id
             and tf.user_id = ${userId} and tf.last_read_at >= x.created_at))
      end), 0)::int as n
    from conversation_members m join conversations c on c.id = m.conversation_id
    where m.user_id = ${userId} and c.organization_id = ${organizationId} and c.archived_at is null and c.last_seq > m.last_read_seq`);
  return Number([...rows][0]?.n ?? 0);
}

/** Sidebar: my conversations with unread + mention counts and the last message. */
export async function listMyConversations(tx: Tx, organizationId: string, userId: string) {
  const rows = await tx.execute<{
    id: string;
    kind: ConversationKind;
    name: string | null;
    topic: string | null;
    is_default: boolean;
    archived_at: string | null;
    last_seq: number;
    last_message_at: string | null;
    last_read_seq: number;
    muted: boolean;
    section_id: string | null;
    unread: number;
    mentions: number;
    member_ids: string[];
    last_id: string | null;
    last_body: string | null;
    last_author: string | null;
    last_kind: string | null;
    last_data: Record<string, unknown> | null;
  }>(sql`
    -- last_message_at = time of the newest real message (same one as the preview), so a channel with only
    -- "joined" notices shows no date (Amit 2026-12-07)
    select c.id, c.kind, c.name, c.topic, c.is_default, c.archived_at, c.last_seq, date_trunc('milliseconds', l.created_at) as last_message_at,
      m.last_read_seq, m.muted, m.section_id,
      (select count(*)::int from messages x where x.conversation_id = c.id and x.seq > m.last_read_seq and x.thread_root_id is null
         and x.deleted_at is null and x.kind <> 'system' and (x.author_id is distinct from ${userId}) and ${notBlockedBy(userId, sql`x.author_id`)}) as unread,
      (select count(*)::int from messages x where x.conversation_id = c.id and x.seq > m.last_read_seq and x.deleted_at is null
         and (${userId} = any(x.mentions) or x.mention_all) and (x.author_id is distinct from ${userId}) and ${notBlockedBy(userId, sql`x.author_id`)}
           and not exists (select 1 from thread_follows tf where x.thread_root_id is not null and tf.root_id = x.thread_root_id
             and tf.user_id = ${userId} and tf.last_read_at >= x.created_at)) as mentions,
      (select array_agg(cm.user_id) from conversation_members cm where cm.conversation_id = c.id) as member_ids,
      l.id as last_id, l.body as last_body, l.author_id as last_author, l.kind as last_kind, l.data as last_data
    from conversation_members m
    join conversations c on c.id = m.conversation_id
    -- preview = newest real message (not "Priya joined" notices, which have no text)
    left join lateral (select id, body, author_id, kind, data, created_at from messages y where y.conversation_id = c.id and y.thread_root_id is null and y.deleted_at is null and y.kind <> 'system'
      and ${notBlockedBy(userId, sql`y.author_id`)}
      order by y.seq desc limit 1) l on true
    where m.user_id = ${userId} and c.organization_id = ${organizationId} and c.archived_at is null
      -- a direct message with someone I blocked leaves the list until I unblock them
      and not (c.kind = 'dm' and exists (select 1 from conversation_members o where o.conversation_id = c.id and o.user_id <> ${userId} and not ${notBlockedBy(userId, sql`o.user_id`)}))
    order by coalesce(l.created_at, c.created_at) desc
  `);
  const list = [...rows];
  const lastIds = list.map((r) => r.last_id).filter((id): id is string => Boolean(id));
  const atts = lastIds.length
    ? await tx
        .select({ messageId: schema.attachments.messageId, name: schema.attachments.name, mime: schema.attachments.mime })
        .from(schema.attachments)
        .where(inArray(schema.attachments.messageId, lastIds))
        .orderBy(asc(schema.attachments.createdAt))
    : [];
  const attMap = new Map<string, { name: string; mime: string }[]>();
  for (const a of atts) {
    if (!a.messageId) continue;
    const arr = attMap.get(a.messageId);
    if (arr) arr.push({ name: a.name, mime: a.mime });
    else attMap.set(a.messageId, [{ name: a.name, mime: a.mime }]);
  }
  return list.map(({ last_id, ...r }) => ({
    ...r,
    last_seq: Number(r.last_seq),
    last_read_seq: Number(r.last_read_seq),
    last_attachments: last_id ? (attMap.get(last_id) ?? []) : [],
  }));
}
export type MyConversation = Awaited<ReturnType<typeof listMyConversations>>[number];

/** Messages + files search inside conversations this person belongs to. */
export async function searchMessages(
  tx: Tx,
  organizationId: string,
  userId: string,
  q: { text?: string; fromUserId?: string; conversationId?: string; hasFile?: boolean; mentionsMe?: boolean; after?: Date; before?: Date; limit?: number },
) {
  const text = q.text?.trim().slice(0, 200) ?? "";
  const conds = [
    sql`m.organization_id = ${organizationId}`,
    sql`m.deleted_at is null`,
    sql`m.kind = 'text'`,
    notBlockedBy(userId, sql`m.author_id`),
    sql`exists (select 1 from conversation_members cm where cm.conversation_id = m.conversation_id and cm.user_id = ${userId})`,
  ];
  if (text) conds.push(sql`(m.body_tsv @@ websearch_to_tsquery('simple', ${text}) or m.body ilike ${`%${text.replace(/[%_]/g, "")}%`})`);
  if (q.fromUserId) conds.push(sql`m.author_id = ${q.fromUserId}`);
  if (q.conversationId) conds.push(sql`m.conversation_id = ${q.conversationId}`);
  if (q.hasFile) conds.push(sql`exists (select 1 from attachments a where a.message_id = m.id)`);
  if (q.mentionsMe) conds.push(sql`${userId} = any(m.mentions)`);
  if (q.after) conds.push(sql`m.created_at >= ${q.after.toISOString()}::timestamptz`);
  if (q.before) conds.push(sql`m.created_at < ${q.before.toISOString()}::timestamptz`);
  const rows = await tx.execute<{ id: string }>(sql`
    select m.id from messages m where ${sql.join(conds, sql` and `)}
    order by ${text ? sql`ts_rank(m.body_tsv, websearch_to_tsquery('simple', ${text})) desc,` : sql``} m.created_at desc
    limit ${Math.min(q.limit ?? 30, 100)}`);
  const ids = [...rows].map((r) => r.id);
  if (!ids.length) return [];
  const msgs = await tx.select().from(schema.messages).where(inArray(schema.messages.id, ids));
  const order = new Map(ids.map((id, i) => [id, i]));
  return toPayloads(tx, msgs.sort((a, b) => order.get(a.id)! - order.get(b.id)!));
}

export async function searchFiles(tx: Tx, organizationId: string, userId: string, text: string, conversationId?: string) {
  const rows = await tx
    .select({ a: schema.attachments, convName: schema.conversations.name, convKind: schema.conversations.kind })
    .from(schema.attachments)
    .innerJoin(schema.conversations, eq(schema.conversations.id, schema.attachments.conversationId))
    .where(
      and(
        eq(schema.attachments.organizationId, organizationId),
        sql`${schema.attachments.messageId} is not null`,
        conversationId ? eq(schema.attachments.conversationId, conversationId) : undefined,
        notBlockedBy(userId, sql`${schema.attachments.uploaderId}`),
        text ? sql`${schema.attachments.name} ilike ${`%${text.replace(/[%_]/g, "")}%`}` : undefined,
        sql`exists (select 1 from conversation_members cm where cm.conversation_id = ${schema.attachments.conversationId} and cm.user_id = ${userId})`,
      ),
    )
    .orderBy(desc(schema.attachments.createdAt))
    .limit(50);
  return rows;
}

/**
 * A message from an integration (incoming webhook or API key) — no person as author. The bot's name rides in
 * data.bot and the web/phone apps show it with a "BOT" tag. @mentions of members and @here still notify.
 */
export async function postBotMessage(tx: Tx, fx: ChatEffects, input: { conversationId: string; text: string; bot: { name: string; via: "webhook" | "api"; id: string } }) {
  const conv = await tx.query.conversations.findFirst({ where: eq(schema.conversations.id, input.conversationId) });
  if (!conv || conv.kind === "dm" || conv.kind === "group") throw new ChatError("Channel not found", 404);
  if (conv.archivedAt) throw new ChatError("This channel is archived", 409);
  const body = cleanText(input.text.replace(/\r\n/g, "\n").trim());
  if (!body) throw new ChatError('"text" is required');
  if (body.length > MAX_MESSAGE_LENGTH) throw new ChatError(`Messages can be up to ${MAX_MESSAGE_LENGTH} characters`);
  const memberIds = await memberIdsOf(tx, conv.id);
  const { mentions, mentionAll } = parseMentions(body, new Set(memberIds));
  const seq = await nextSeq(tx, conv.id);
  const [msg] = await tx
    .insert(schema.messages)
    .values({
      organizationId: conv.organizationId, conversationId: conv.id, seq, authorId: null, kind: "text", body, mentions, mentionAll,
      data: { bot: { name: input.bot.name.slice(0, 60), via: input.bot.via, id: input.bot.id } },
    })
    .returning();
  const [payload] = await toPayloads(tx, [msg!]);
  fx.emits.push({ rooms: memberIds.map(rooms.user), event: RealtimeEvent.ChatMessage, payload });
  if (firstUrl(body)) fx.unfurl.push(msg!.id);
  await notifyForMessage(tx, fx, { conv, msg: msg!, memberIds, followers: [], mentions, mentionAll });
  return payload!;
}

export { convRoom };

/** Public channels in the org (Browse channels, web + phone), with member counts and whether I'm in each. */
export async function listPublicChannels(tx: Tx, organizationId: string, userId: string) {
  const chans = await tx
    .select({ id: schema.conversations.id, name: schema.conversations.name, topic: schema.conversations.topic, members: count(schema.conversationMembers.userId) })
    .from(schema.conversations)
    .leftJoin(schema.conversationMembers, eq(schema.conversationMembers.conversationId, schema.conversations.id))
    .where(and(eq(schema.conversations.organizationId, organizationId), eq(schema.conversations.kind, "channel"), isNull(schema.conversations.archivedAt)))
    .groupBy(schema.conversations.id)
    .orderBy(asc(schema.conversations.name));
  const mine = new Set((await tx.select({ c: schema.conversationMembers.conversationId }).from(schema.conversationMembers).where(eq(schema.conversationMembers.userId, userId))).map((r) => r.c));
  return chans.map((c) => ({ ...c, joined: mine.has(c.id) }));
}


// ───────────── Forward, Mark unread, Save for later, @groups (Slack/Cliq gap list, step 5) ─────────────

/** What a forwarded message shows of the original (a copy, so it stays readable for everyone in the new chat). */
export type Forwarded = { id: string; conversationId: string; from: string; authorId: string | null; text: string; createdAt: string; files: { name: string; mime: string }[] };

/** Members of the @mentioned teams who are in this conversation. */
async function teamMentionUserIds(tx: Tx, organizationId: string, body: string, memberIds: string[]) {
  const teamIds = teamIdsIn(body);
  if (!teamIds.length || !memberIds.length) return [];
  const rows = await tx
    .select({ userId: schema.teamMembers.userId })
    .from(schema.teamMembers)
    .innerJoin(schema.teams, eq(schema.teams.id, schema.teamMembers.teamId))
    .where(and(eq(schema.teams.organizationId, organizationId), inArray(schema.teams.id, teamIds), inArray(schema.teamMembers.userId, memberIds)));
  return [...new Set(rows.map((r) => r.userId))];
}

/** Teams people can @mention (composer pickers on web and phone). */
export async function mentionableTeams(tx: Tx, organizationId: string) {
  const rows = await tx
    .select({ id: schema.teams.id, name: schema.teams.name, members: sql<number>`count(${schema.teamMembers.userId})::int` })
    .from(schema.teams)
    .leftJoin(schema.teamMembers, eq(schema.teamMembers.teamId, schema.teams.id))
    .where(eq(schema.teams.organizationId, organizationId))
    .groupBy(schema.teams.id)
    .orderBy(asc(schema.teams.name));
  return rows.filter((t) => t.members > 0);
}

/**
 * Forward a message to other conversations I'm in (up to 10), with an optional note. Each copy shows who wrote the
 * original, where and when; files are listed by name (open them from the original).
 */
export async function forwardMessage(tx: Tx, fx: ChatEffects, input: { messageId: string; userId: string; conversationIds: string[]; note?: string }) {
  if (!/^[0-9a-f-]{36}$/i.test(input.messageId)) throw new ChatError("Message not found", 404);
  const orig = await tx.query.messages.findFirst({ where: eq(schema.messages.id, input.messageId) });
  if (!orig || orig.deletedAt || orig.kind === "system") throw new ChatError("Message not found", 404);
  const src = await readableConversation(tx, orig.conversationId, input.userId);
  if (!src?.member) throw new ChatError("Message not found", 404);
  const targets = [...new Set(input.conversationIds)].slice(0, 10);
  if (!targets.length) throw new ChatError("Pick where to forward it");
  const files = await tx.select({ name: schema.attachments.name, mime: schema.attachments.mime }).from(schema.attachments).where(eq(schema.attachments.messageId, orig.id));
  const fromName = src.conv.kind === "channel" || src.conv.kind === "private" ? `#${src.conv.name}` : "a direct message";
  const forward: Forwarded = {
    id: orig.id,
    conversationId: orig.conversationId,
    from: fromName,
    authorId: orig.authorId,
    text: clipText(orig.body, 2000),
    createdAt: orig.createdAt.toISOString(),
    files: files.slice(0, 10),
  };
  const out: ChatMessagePayload[] = [];
  for (const conversationId of targets) out.push(await sendMessage(tx, fx, { conversationId, authorId: input.userId, body: (input.note ?? "").slice(0, MAX_MESSAGE_LENGTH), forward }));
  return out;
}

/** "Mark as unread": my read position goes back to just before this message, so it and everything after are new again. */
export async function markUnread(tx: Tx, fx: ChatEffects, messageId: string, userId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(messageId)) throw new ChatError("Message not found", 404);
  const m = await tx.query.messages.findFirst({ where: eq(schema.messages.id, messageId) });
  if (!m || m.deletedAt) throw new ChatError("Message not found", 404);
  const member = await getMembership(tx, m.conversationId, userId);
  if (!member) throw new ChatError("Join the channel first", 403);
  // A thread reply marks the thread's root (the conversation list counts top-level messages)
  const at = m.threadRootId ? ((await tx.query.messages.findFirst({ where: eq(schema.messages.id, m.threadRootId) }))?.seq ?? m.seq) : m.seq;
  const seq = Math.max(0, at - 1);
  await tx.update(schema.conversationMembers).set({ lastReadSeq: seq }).where(and(eq(schema.conversationMembers.conversationId, m.conversationId), eq(schema.conversationMembers.userId, userId)));
  fx.emits.push({ rooms: [rooms.user(userId)], event: RealtimeEvent.ChatRead, payload: { conversationId: m.conversationId, userId, seq, unread: true } });
  fx.emits.push({ rooms: [rooms.user(userId)], event: RealtimeEvent.ChatConversation, payload: { conversationId: m.conversationId } });
  return { conversationId: m.conversationId, seq };
}

/** Saved for later: newest first, with the conversation each one is in (deleted or no-longer-readable ones dropped). */
export async function listSaved(tx: Tx, organizationId: string, userId: string, savedIds: string[]) {
  if (!savedIds.length) return [];
  const rows = await tx
    .select({ m: schema.messages, convName: schema.conversations.name, convKind: schema.conversations.kind })
    .from(schema.messages)
    .innerJoin(schema.conversations, eq(schema.conversations.id, schema.messages.conversationId))
    .innerJoin(schema.conversationMembers, and(eq(schema.conversationMembers.conversationId, schema.messages.conversationId), eq(schema.conversationMembers.userId, userId)))
    .where(and(eq(schema.messages.organizationId, organizationId), inArray(schema.messages.id, savedIds), isNull(schema.messages.deletedAt), notBlockedBy(userId, sql`${schema.messages.authorId}`)));
  const payloads = await toPayloads(tx, rows.map((r) => r.m));
  const order = new Map(savedIds.map((id, i) => [id, i]));
  return payloads
    .map((p) => {
      const r = rows.find((x) => x.m.id === p.id)!;
      return { message: p, conversation: { id: p.conversationId, name: r.convName, kind: r.convKind } };
    })
    .sort((a, b) => order.get(b.message.id)! - order.get(a.message.id)!);
}


// ───────────── Drafts that follow you between devices, custom sidebar sections (migration 0022) ─────────────

const UUID = /^[0-9a-f-]{36}$/i;
/** "convId" or "convId:threadRootId" */
export function draftTarget(conversationId: string, threadRootId?: string | null) {
  return threadRootId ? `${conversationId}:${threadRootId}` : conversationId;
}

/** All my unsent drafts in this organisation (newest first). */
export async function listDrafts(tx: Tx, organizationId: string, userId: string) {
  return tx
    .select({ target: schema.messageDrafts.target, conversationId: schema.messageDrafts.conversationId, body: schema.messageDrafts.body, updatedAt: schema.messageDrafts.updatedAt })
    .from(schema.messageDrafts)
    .where(and(eq(schema.messageDrafts.organizationId, organizationId), eq(schema.messageDrafts.userId, userId)))
    .orderBy(desc(schema.messageDrafts.updatedAt))
    .limit(200);
}

/** Save (or with an empty body, clear) my draft for one message box. Tells my other devices. */
export async function saveDraft(tx: Tx, fx: ChatEffects, input: { organizationId: string; userId: string; conversationId: string; threadRootId?: string | null; body: string }) {
  if (!UUID.test(input.conversationId) || (input.threadRootId && !UUID.test(input.threadRootId))) throw new ChatError("Conversation not found", 404);
  const r = await readableConversation(tx, input.conversationId, input.userId);
  if (!r?.member) throw new ChatError("Conversation not found", 404);
  const target = draftTarget(input.conversationId, input.threadRootId);
  const body = String(input.body ?? "").slice(0, MAX_MESSAGE_LENGTH);
  if (!body.trim()) {
    await tx.delete(schema.messageDrafts).where(and(eq(schema.messageDrafts.organizationId, input.organizationId), eq(schema.messageDrafts.userId, input.userId), eq(schema.messageDrafts.target, target)));
  } else {
    await tx
      .insert(schema.messageDrafts)
      .values({ organizationId: input.organizationId, userId: input.userId, target, conversationId: input.conversationId, body, updatedAt: new Date() })
      .onConflictDoUpdate({ target: [schema.messageDrafts.organizationId, schema.messageDrafts.userId, schema.messageDrafts.target], set: { body, updatedAt: new Date() } });
  }
  fx.emits.push({ rooms: [rooms.user(input.userId)], event: RealtimeEvent.ChatConversation, payload: { conversationId: input.conversationId, draft: true } });
  return { target, body: body.trim() ? body : "" };
}

export const MAX_SECTIONS = 20;
export async function listSections(tx: Tx, organizationId: string, userId: string) {
  return tx
    .select({ id: schema.chatSections.id, name: schema.chatSections.name, position: schema.chatSections.position })
    .from(schema.chatSections)
    .where(and(eq(schema.chatSections.organizationId, organizationId), eq(schema.chatSections.userId, userId)))
    .orderBy(asc(schema.chatSections.position), asc(schema.chatSections.createdAt));
}

const sectionName = (raw: string) => {
  const n = String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
  if (!n) throw new ChatError("Give the section a name");
  return n;
};
async function mySection(tx: Tx, organizationId: string, userId: string, id: string) {
  if (!UUID.test(id)) throw new ChatError("Section not found", 404);
  const s = await tx.query.chatSections.findFirst({ where: and(eq(schema.chatSections.id, id), eq(schema.chatSections.organizationId, organizationId), eq(schema.chatSections.userId, userId)) });
  if (!s) throw new ChatError("Section not found", 404);
  return s;
}
const sectionsChanged = (fx: ChatEffects, userId: string) => fx.emits.push({ rooms: [rooms.user(userId)], event: RealtimeEvent.ChatConversation, payload: { sections: true } });

export async function createSection(tx: Tx, fx: ChatEffects, organizationId: string, userId: string, name: string) {
  const list = await listSections(tx, organizationId, userId);
  if (list.length >= MAX_SECTIONS) throw new ChatError(`You can have up to ${MAX_SECTIONS} sections`, 409);
  const [row] = await tx.insert(schema.chatSections).values({ organizationId, userId, name: sectionName(name), position: (list.at(-1)?.position ?? -1) + 1 }).returning();
  sectionsChanged(fx, userId);
  return { id: row!.id, name: row!.name, position: row!.position };
}

export async function renameSection(tx: Tx, fx: ChatEffects, organizationId: string, userId: string, id: string, name: string) {
  await mySection(tx, organizationId, userId, id);
  await tx.update(schema.chatSections).set({ name: sectionName(name) }).where(eq(schema.chatSections.id, id));
  sectionsChanged(fx, userId);
}

/** Delete a section; its conversations go back to Channels / Direct messages. */
export async function deleteSection(tx: Tx, fx: ChatEffects, organizationId: string, userId: string, id: string) {
  await mySection(tx, organizationId, userId, id);
  await tx.update(schema.conversationMembers).set({ sectionId: null }).where(and(eq(schema.conversationMembers.userId, userId), eq(schema.conversationMembers.sectionId, id)));
  await tx.delete(schema.chatSections).where(eq(schema.chatSections.id, id));
  sectionsChanged(fx, userId);
}

/** Move a section up (-1) or down (+1). */
export async function moveSection(tx: Tx, fx: ChatEffects, organizationId: string, userId: string, id: string, dir: number) {
  const list = await listSections(tx, organizationId, userId);
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) throw new ChatError("Section not found", 404);
  const j = i + (dir < 0 ? -1 : 1);
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j]!, list[i]!];
  for (const [k, sct] of list.entries()) await tx.update(schema.chatSections).set({ position: k }).where(eq(schema.chatSections.id, sct.id));
  sectionsChanged(fx, userId);
}

/** Put one of my conversations in a section (or null = back to the usual groups). */
export async function setConversationSection(tx: Tx, fx: ChatEffects, organizationId: string, userId: string, conversationId: string, sectionId: string | null) {
  if (sectionId) await mySection(tx, organizationId, userId, sectionId);
  if (!UUID.test(conversationId)) throw new ChatError("Conversation not found", 404);
  const res = await tx
    .update(schema.conversationMembers)
    .set({ sectionId: sectionId || null })
    .where(and(eq(schema.conversationMembers.conversationId, conversationId), eq(schema.conversationMembers.userId, userId)))
    .returning({ c: schema.conversationMembers.conversationId });
  if (!res.length) throw new ChatError("Conversation not found", 404);
  sectionsChanged(fx, userId);
}


// ───────────── Round 2: edit history, rich cards (polls) ─────────────

/**
 * A card message written by a person (a poll…): kind "card", with the text shown in the chat list and in
 * notifications. Notifies like a normal message (DMs, @channel rules) and emits it to the members.
 */
export async function postRichMessage(tx: Tx, fx: ChatEffects, input: { conversationId: string; authorId: string; body: string; data: Record<string, unknown> }) {
  const { conv } = await requireMember(tx, input.conversationId, input.authorId);
  const memberIds = await memberIdsOf(tx, conv.id);
  if (conv.kind === "dm") await assertNotBlocked(tx, conv.organizationId, input.authorId, memberIds.find((u) => u !== input.authorId));
  const seq = await nextSeq(tx, conv.id);
  const [msg] = await tx
    .insert(schema.messages)
    .values({ organizationId: conv.organizationId, conversationId: conv.id, seq, authorId: input.authorId, kind: "card", body: input.body.slice(0, MAX_MESSAGE_LENGTH), data: input.data })
    .returning();
  await tx.update(schema.conversationMembers).set({ lastReadSeq: seq }).where(and(eq(schema.conversationMembers.conversationId, conv.id), eq(schema.conversationMembers.userId, input.authorId)));
  await notifyForMessage(tx, fx, { conv, msg: msg!, memberIds, followers: [], mentions: [], mentionAll: false });
  return { msg: msg!, memberIds };
}

/** Send the latest version of a message to everyone in its conversation (e.g. a poll's results changed). */
export async function emitMessageUpdate(tx: Tx, fx: ChatEffects, messageId: string) {
  const m = await tx.query.messages.findFirst({ where: eq(schema.messages.id, messageId) });
  if (!m) return null;
  const [p] = await toPayloads(tx, [m]);
  fx.emits.push({ rooms: (await memberIdsOf(tx, m.conversationId)).map(rooms.user), event: RealtimeEvent.ChatMessage, payload: p });
  return p!;
}

export type MessageVersion = { body: string; at: string; current: boolean; original: boolean };

/**
 * "Edit history" for an edited message: every version, newest first (the current text on top, the original at the
 * bottom), each with the time it was written. Members of the conversation only.
 */
export async function listMessageEdits(tx: Tx, messageId: string, userId: string): Promise<{ messageId: string; conversationId: string; authorId: string | null; versions: MessageVersion[] }> {
  if (!/^[0-9a-f-]{36}$/i.test(messageId)) throw new ChatError("Message not found", 404);
  const msg = await tx.query.messages.findFirst({ where: eq(schema.messages.id, messageId) });
  if (!msg || msg.deletedAt) throw new ChatError("Message not found", 404);
  const member = await getMembership(tx, msg.conversationId, userId);
  if (!member) throw new ChatError("Message not found", 404);
  const edits = await tx.select().from(schema.messageEdits).where(eq(schema.messageEdits.messageId, msg.id)).orderBy(asc(schema.messageEdits.createdAt)).limit(100);
  // edits[i].body was written at edits[i-1].createdAt (or when the message was sent, for the first one)
  const older: MessageVersion[] = edits.map((e, i) => ({ body: e.body, at: (i ? edits[i - 1]!.createdAt : msg.createdAt).toISOString(), current: false, original: i === 0 }));
  const current: MessageVersion = { body: msg.body, at: (edits.at(-1)?.createdAt ?? msg.editedAt ?? msg.createdAt).toISOString(), current: true, original: !edits.length };
  return { messageId: msg.id, conversationId: msg.conversationId, authorId: msg.authorId, versions: [current, ...older.reverse()] };
}
