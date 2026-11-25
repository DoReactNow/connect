"use server";

import { and, eq } from "drizzle-orm";
import { audit, getDb, isAdminRole, schema } from "@connect/db";
import {
  ChatError,
  createSection,
  deleteSection,
  moveSection,
  renameSection,
  saveDraft,
  setConversationSection,
  cancelMessageReminder,
  createChannel,
  listMyReminders,
  setMessageReminder,
  deleteMessage,
  editMessage,
  emitConversation,
  forwardMessage,
  joinChannel,
  leaveConversation,
  markRead,
  markUnread,
  normalizeChannelName,
  openDirect,
  sendMessage,
  setPinned,
  setThreadFollow,
  systemMessage,
  toggleReaction,
} from "@connect/db/chat";
import { RealtimeEvent, rooms } from "@connect/shared";
import { chatAction } from "@/lib/chat";

export async function sendMessageAction(input: { conversationId: string; body: string; threadRootId?: string | null; attachmentIds?: string[]; clientId?: string; quoteId?: string | null; alsoToChannel?: boolean }) {
  const { conversationId, body, threadRootId, attachmentIds, clientId, quoteId, alsoToChannel } = input; // never pass internal fields through
  return chatAction(({ tx, fx, ctx }) => sendMessage(tx, fx, { conversationId, body, threadRootId, attachmentIds, clientId, quoteId, alsoToChannel: Boolean(alsoToChannel), authorId: ctx.user.id }));
}
export async function followThreadAction(rootId: string, follow: boolean) {
  return chatAction(({ tx, ctx }) => setThreadFollow(tx, rootId, ctx.user.id, follow));
}
export async function editMessageAction(messageId: string, body: string) {
  return chatAction(({ tx, fx, ctx }) => editMessage(tx, fx, messageId, ctx.user.id, body));
}
export async function deleteMessageAction(messageId: string) {
  return chatAction(({ tx, fx, ctx }) => deleteMessage(tx, fx, messageId, ctx.user.id, isAdminRole(ctx.role)));
}
export async function reactAction(messageId: string, emoji: string) {
  return chatAction(({ tx, fx, ctx }) => toggleReaction(tx, fx, messageId, ctx.user.id, emoji));
}
/** Remind me about this message: when = "20m" | "1h" | "3h" | "tomorrow" | an ISO date-time. */
export async function setReminderAction(messageId: string, when: string) {
  return chatAction(({ tx, ctx }) => setMessageReminder(tx, { messageId: String(messageId), userId: ctx.user.id, when: String(when) }));
}
export async function cancelReminderAction(reminderId: string) {
  return chatAction(({ tx, ctx }) => cancelMessageReminder(tx, ctx.user.id, String(reminderId)));
}
/** My pending reminders (all, or for one message). */
export async function myRemindersAction(messageId?: string | null) {
  return chatAction(({ tx, ctx }) => listMyReminders(tx, ctx.org.id, ctx.user.id, { messageId: messageId ? String(messageId) : undefined }));
}
export async function pinAction(messageId: string, pinned: boolean) {
  return chatAction(({ tx, fx, ctx }) => setPinned(tx, fx, messageId, ctx.user.id, pinned));
}
export async function markReadAction(conversationId: string, seq: number) {
  return chatAction(({ tx, fx, ctx }) => markRead(tx, fx, conversationId, ctx.user.id, Math.floor(seq)));
}

/** Mark as unread (from this message on). Web + phone. */
export async function markUnreadAction(messageId: string) {
  return chatAction(({ tx, fx, ctx }) => markUnread(tx, fx, String(messageId), ctx.user.id));
}
/** Forward a message to up to 10 of my conversations, with an optional note. */
export async function forwardMessageAction(input: { messageId: string; conversationIds: string[]; note?: string }) {
  const r = await chatAction(({ tx, fx, ctx }) => forwardMessage(tx, fx, { messageId: String(input.messageId), userId: ctx.user.id, conversationIds: (input.conversationIds ?? []).map(String), note: input.note ? String(input.note) : undefined }));
  return r.ok ? { ok: true as const, data: { count: r.data.length } } : r;
}
export async function createChannelAction(input: { name: string; kind: "channel" | "private"; topic?: string; memberIds?: string[] }) {
  const r = await chatAction(({ tx, fx, ctx }) => createChannel(tx, fx, { ...input, organizationId: ctx.org.id, createdBy: ctx.user.id, creatorRole: ctx.role }));
  if (r.ok) {
    const { org, user } = await import("@/lib/session").then((m) => m.requireOrg());
    await audit(getDb(), { organizationId: org.id, actorUserId: user.id, action: "chat.channel_created", targetType: "conversation", targetId: r.data.id, data: { name: r.data.name, kind: r.data.kind } });
  }
  return r.ok ? { ok: true as const, data: { id: r.data.id } } : r;
}
export async function openDirectAction(userIds: string[]) {
  const r = await chatAction(({ tx, fx, ctx }) => openDirect(tx, fx, ctx.org.id, ctx.user.id, userIds));
  return r.ok ? { ok: true as const, data: { id: r.data.id } } : r;
}
export async function joinChannelAction(conversationId: string) {
  const r = await chatAction(({ tx, fx, ctx }) => joinChannel(tx, fx, conversationId, ctx.user.id));
  return r.ok ? { ok: true as const, data: { id: r.data.id } } : r;
}
export async function leaveAction(conversationId: string) {
  return chatAction(({ tx, fx, ctx }) => leaveConversation(tx, fx, conversationId, ctx.user.id));
}
export async function muteAction(conversationId: string, muted: boolean) {
  return chatAction(async ({ tx, fx, ctx }) => {
    await tx
      .update(schema.conversationMembers)
      .set({ muted })
      .where(and(eq(schema.conversationMembers.conversationId, conversationId), eq(schema.conversationMembers.userId, ctx.user.id)));
    fx.emits.push({ rooms: [rooms.user(ctx.user.id)], event: RealtimeEvent.ChatConversation, payload: { conversationId } });
  });
}

/** Channel admins (and org owners/admins) can rename, set the topic, archive and manage members. */
async function requireChannelAdmin(tx: Parameters<Parameters<typeof chatAction>[0]>[0]["tx"], conversationId: string, userId: string, orgRole: string) {
  const conv = await tx.query.conversations.findFirst({ where: eq(schema.conversations.id, conversationId) });
  if (!conv || conv.kind === "dm") throw new ChatError("Conversation not found", 404);
  const me = await tx.query.conversationMembers.findFirst({ where: and(eq(schema.conversationMembers.conversationId, conv.id), eq(schema.conversationMembers.userId, userId)) });
  if (!isAdminRole(orgRole) && me?.role !== "admin") throw new ChatError("Only channel admins can change this", 403);
  return conv;
}

export async function updateConversationAction(conversationId: string, input: { name?: string; topic?: string; isDefault?: boolean; archived?: boolean }) {
  const r = await updateConversation(conversationId, input);
  if (r.ok && r.data) await audit(getDb(), { organizationId: r.data.orgId, actorUserId: r.data.userId, action: "chat.channel_updated", targetType: "conversation", targetId: conversationId, data: { ...input } });
  return r.ok ? { ok: true as const } : r;
}

async function updateConversation(conversationId: string, input: { name?: string; topic?: string; isDefault?: boolean; archived?: boolean }) {
  return chatAction(async ({ tx, fx, ctx }) => {
    const conv = await requireChannelAdmin(tx, conversationId, ctx.user.id, ctx.role);
    const patch: Partial<typeof schema.conversations.$inferInsert> = {};
    if (input.name !== undefined && conv.kind !== "group") {
      const n = normalizeChannelName(input.name);
      if (!n) throw new ChatError("Channel names use 2–40 letters, numbers or dashes");
      if (n !== conv.name) {
        const clash = await tx.query.conversations.findFirst({ where: and(eq(schema.conversations.organizationId, ctx.org.id), eq(schema.conversations.name, n)) });
        if (clash) throw new ChatError(`#${n} already exists`, 409);
        patch.name = n;
      }
    }
    if (input.name !== undefined && conv.kind === "group") patch.name = input.name.trim().slice(0, 60) || null;
    if (input.topic !== undefined) patch.topic = input.topic.trim().slice(0, 250) || null;
    if (input.isDefault !== undefined) {
      if (!isAdminRole(ctx.role)) throw new ChatError("Only owners and admins choose default channels", 403);
      if (conv.kind !== "channel") throw new ChatError("Only public channels can be default channels");
      patch.isDefault = input.isDefault;
    }
    if (input.archived !== undefined) patch.archivedAt = input.archived ? new Date() : null;
    if (!Object.keys(patch).length) return null;
    const [updated] = await tx.update(schema.conversations).set(patch).where(eq(schema.conversations.id, conv.id)).returning();
    if (patch.name && conv.kind !== "group") await systemMessage(tx, fx, updated!, ctx.user.id, { event: "renamed", from: conv.name, to: patch.name });
    if (patch.topic !== undefined) await systemMessage(tx, fx, updated!, ctx.user.id, { event: "topic", topic: patch.topic });
    if (patch.archivedAt !== undefined) await systemMessage(tx, fx, updated!, ctx.user.id, { event: patch.archivedAt ? "archived" : "unarchived" });
    if (patch.isDefault) {
      const everyone = await tx.select({ userId: schema.members.userId }).from(schema.members).where(eq(schema.members.organizationId, ctx.org.id));
      await tx
        .insert(schema.conversationMembers)
        .values(everyone.map((m) => ({ organizationId: ctx.org.id, conversationId: conv.id, userId: m.userId, lastReadSeq: updated!.lastSeq })))
        .onConflictDoNothing();
    }
    await emitConversation(tx, fx, conv.id);
    return { orgId: ctx.org.id, userId: ctx.user.id };
  });
}

export async function addMembersAction(conversationId: string, userIds: string[]) {
  return chatAction(async ({ tx, fx, ctx }) => {
    const conv = await tx.query.conversations.findFirst({ where: eq(schema.conversations.id, conversationId) });
    if (!conv || conv.kind === "dm") throw new ChatError("Conversation not found", 404);
    const me = await tx.query.conversationMembers.findFirst({ where: and(eq(schema.conversationMembers.conversationId, conv.id), eq(schema.conversationMembers.userId, ctx.user.id)) });
    if (!me) throw new ChatError("Join first", 403);
    if (conv.kind === "private" && me.role !== "admin" && !isAdminRole(ctx.role)) throw new ChatError("Only channel admins can add people to a private channel", 403);
    const valid = await tx.select({ userId: schema.members.userId }).from(schema.members).where(and(eq(schema.members.organizationId, ctx.org.id)));
    const ok = userIds.filter((u) => valid.some((v) => v.userId === u)).slice(0, 50);
    if (!ok.length) return;
    const added = await tx
      .insert(schema.conversationMembers)
      .values(ok.map((userId) => ({ organizationId: ctx.org.id, conversationId: conv.id, userId, lastReadSeq: Math.max(0, conv.lastSeq - 20) })))
      .onConflictDoNothing()
      .returning({ userId: schema.conversationMembers.userId });
    if (added.length) await systemMessage(tx, fx, conv, ctx.user.id, { event: "added", userIds: added.map((a) => a.userId) });
    await emitConversation(tx, fx, conv.id);
  });
}

export async function removeMemberAction(conversationId: string, userId: string) {
  return chatAction(async ({ tx, fx, ctx }) => {
    const conv = await requireChannelAdmin(tx, conversationId, ctx.user.id, ctx.role);
    if (conv.isDefault) throw new ChatError("Everyone stays in default channels");
    const before = (await tx.select({ u: schema.conversationMembers.userId }).from(schema.conversationMembers).where(eq(schema.conversationMembers.conversationId, conv.id))).map((r) => r.u);
    await tx.delete(schema.conversationMembers).where(and(eq(schema.conversationMembers.conversationId, conv.id), eq(schema.conversationMembers.userId, userId)));
    await systemMessage(tx, fx, conv, ctx.user.id, { event: "removed", userIds: [userId] }, before);
    await emitConversation(tx, fx, conv.id, [userId]);
  });
}

/** Availability + custom status (shown next to your name). */
export async function setMyStatusAction(input: { status: "available" | "away" | "dnd"; text?: string | null; emoji?: string | null; expiresInMinutes?: number | null }) {
  return chatAction(async ({ tx, fx, ctx }) => {
    if (!["available", "away", "dnd"].includes(input.status)) throw new ChatError("Unknown status");
    const text = input.text?.trim().slice(0, 80) || null;
    const expires = input.expiresInMinutes ? new Date(Date.now() + Math.min(input.expiresInMinutes, 60 * 24 * 14) * 60000) : null;
    const values = { status: input.status, statusText: text, statusEmoji: input.emoji?.slice(0, 8) || null, statusExpiresAt: text ? expires : null, updatedAt: new Date() };
    await tx
      .insert(schema.memberStatus)
      .values({ organizationId: ctx.org.id, userId: ctx.user.id, ...values })
      .onConflictDoUpdate({ target: [schema.memberStatus.organizationId, schema.memberStatus.userId], set: values });
    fx.emits.push({ rooms: [rooms.org(ctx.org.id)], event: RealtimeEvent.PresenceUpdate, payload: { userId: ctx.user.id, custom: { status: values.status, text, emoji: values.statusEmoji, expiresAt: expires?.toISOString() ?? null } } });
  });
}

// ───── Drafts that follow you between devices + custom sidebar sections (web + phone) ─────

/** Save my unsent text for a message box (empty = clear). */
export async function saveDraftAction(input: { conversationId: string; threadRootId?: string | null; body: string }) {
  return chatAction(({ tx, fx, ctx }) => saveDraft(tx, fx, { organizationId: ctx.org.id, userId: ctx.user.id, conversationId: String(input.conversationId), threadRootId: input.threadRootId ? String(input.threadRootId) : null, body: String(input.body ?? "") }));
}
export async function createSectionAction(name: string) {
  return chatAction(({ tx, fx, ctx }) => createSection(tx, fx, ctx.org.id, ctx.user.id, String(name)));
}
export async function renameSectionAction(id: string, name: string) {
  return chatAction(({ tx, fx, ctx }) => renameSection(tx, fx, ctx.org.id, ctx.user.id, String(id), String(name)));
}
export async function deleteSectionAction(id: string) {
  return chatAction(({ tx, fx, ctx }) => deleteSection(tx, fx, ctx.org.id, ctx.user.id, String(id)));
}
export async function moveSectionAction(id: string, dir: number) {
  return chatAction(({ tx, fx, ctx }) => moveSection(tx, fx, ctx.org.id, ctx.user.id, String(id), Number(dir)));
}
/** Put a conversation in one of my sections (null = back to Channels / Direct messages). */
export async function setConversationSectionAction(conversationId: string, sectionId: string | null) {
  return chatAction(({ tx, fx, ctx }) => setConversationSection(tx, fx, ctx.org.id, ctx.user.id, String(conversationId), sectionId ? String(sectionId) : null));
}
