"use server";

import { cleanText } from "@connect/shared/moderation";
import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import { audit, getDb, isAdminRole, schema } from "@connect/db";
import { hasPermission } from "@connect/db/people";
import {
  addConversationMembers,
  deleteConversation,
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
  setBlocked,
  setPinned,
  setThreadFollow,
  systemMessage,
  toggleReaction,
  reportContent,
} from "@connect/db/chat";
import { reportEmail, sendMail } from "@/lib/mail";
import { logError } from "@connect/shared";
import { RealtimeEvent, rooms } from "@connect/shared";
import { chatAction } from "@/lib/chat";
import { setStatusAction, type StatusInput } from "../status-actions";
import { isPlatformOwnerUser } from "@connect/db/platform";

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
  return chatAction(async ({ tx, fx, ctx }) => deleteMessage(tx, fx, messageId, ctx.user.id, isAdminRole(ctx.role) || (await hasPermission(tx, ctx.org.id, ctx.user.id, "delete_any_message"))));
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
  return chatAction(async ({ tx, fx, ctx }) => {
    if (!(await hasPermission(tx, ctx.org.id, ctx.user.id, "pin_messages"))) throw new ChatError("You can't pin messages here", 403);
    return setPinned(tx, fx, messageId, ctx.user.id, pinned);
  });
}
export async function markReadAction(conversationId: string, seq: number) {
  return chatAction(({ tx, fx, ctx }) => markRead(tx, fx, conversationId, ctx.user.id, Math.floor(seq)));
}

/**
 * Report a message (messageId) or a person (userId) with a reason: owners/admins are notified in the app and the
 * support inbox (SUPPORT_EMAIL) gets an email. Web + phone (rpc "chat.report").
 */
export async function reportAction(input: { messageId?: string | null; userId?: string | null; reason: string; note?: string | null }) {
  const { messageId, userId, reason, note } = input ?? ({} as typeof input);
  let orgName = "";
  const r = await chatAction(({ tx, fx, ctx }) => {
    orgName = ctx.org.name;
    return reportContent(tx, fx, ctx.org.id, ctx.user.id, { messageId, userId, reason, note });
  });
  if (r.ok && process.env.SUPPORT_EMAIL) {
    try {
      await sendMail({ to: process.env.SUPPORT_EMAIL, ...reportEmail({ ...r.data, orgName }) });
    } catch (err) {
      logError("web", "report email failed", err); // the report itself is saved and admins are notified
    }
  }
  return r.ok ? { ok: true as const, data: { id: r.data.id } } : r;
}

/** Block or unblock a person: their messages are hidden for me and we can't send each other direct messages. Web + phone. */
export async function blockAction(userId: string, on: boolean) {
  return chatAction(({ tx, fx, ctx }) => setBlocked(tx, fx, ctx.org.id, ctx.user.id, String(userId), on === true));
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
  const r = await chatAction(async ({ tx, fx, ctx }) => {
    // Custom roles (R2-5): "Create channels" can be switched off for a role (Settings → Chat can still limit it to admins)
    if (!(await hasPermission(tx, ctx.org.id, ctx.user.id, "create_channels"))) throw new ChatError("Your role can’t create channels — ask an admin", 403);
    return createChannel(tx, fx, { ...input, organizationId: ctx.org.id, createdBy: ctx.user.id, creatorRole: ctx.role });
  });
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
/** Delete a channel / private channel / group for everyone (organisation admins, channel admins, group starter). */
export async function deleteConversationAction(conversationId: string) {
  const r = await chatAction(async ({ tx, fx, ctx }) => ({ ...(await deleteConversation(tx, fx, String(conversationId), { userId: ctx.user.id, orgRole: ctx.role })), userId: ctx.user.id }));
  if (r.ok) await audit(getDb(), { organizationId: r.data.organizationId, actorUserId: r.data.userId, action: "chat.conversation_deleted", targetType: "conversation", targetId: String(conversationId), data: { name: r.data.name, kind: r.data.kind, members: r.data.members } });
  return r.ok ? { ok: true as const } : r;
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
      if (!n) throw new ChatError("Channel names use 2–40 letters, numbers or dashes, and no offensive words");
      if (n !== conv.name) {
        const clash = await tx.query.conversations.findFirst({ where: and(eq(schema.conversations.organizationId, ctx.org.id), eq(schema.conversations.name, n)) });
        if (clash) throw new ChatError(`#${n} already exists`, 409);
        patch.name = n;
      }
    }
    if (input.name !== undefined && conv.kind === "group") patch.name = cleanText(input.name.trim().slice(0, 60)) || null;
    if (input.topic !== undefined) patch.topic = cleanText(input.topic.trim().slice(0, 250)) || null;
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
      // Same people as ensureDefaultChannels: not guests, clients or switched-off people (R2-6)
      const everyone = await tx
        .select({ userId: schema.members.userId })
        .from(schema.members)
        .where(and(eq(schema.members.organizationId, ctx.org.id), isNull(schema.members.deactivatedAt), ne(schema.members.role, "guest"), eq(schema.members.external, false)));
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
  const list = Array.isArray(userIds) ? userIds.map(String) : [];
  return chatAction(({ tx, fx, ctx }) =>
    addConversationMembers(tx, fx, {
      organizationId: ctx.org.id,
      conversationId: String(conversationId),
      actorId: ctx.user.id,
      actorOrgRole: ctx.role,
      userIds: list,
    }),
  );
}

export async function removeMemberAction(conversationId: string, userId: string) {
  return chatAction(async ({ tx, fx, ctx }) => {
    const conv = await requireChannelAdmin(tx, conversationId, ctx.user.id, ctx.role);
    if (conv.isDefault) throw new ChatError("Everyone stays in default channels");
    if (userId !== ctx.user.id && (await isPlatformOwnerUser(tx, userId))) throw new ChatError("JD Connect’s platform owner stays in every channel", 403);
    const before = (await tx.select({ u: schema.conversationMembers.userId }).from(schema.conversationMembers).where(eq(schema.conversationMembers.conversationId, conv.id))).map((r) => r.u);
    await tx.delete(schema.conversationMembers).where(and(eq(schema.conversationMembers.conversationId, conv.id), eq(schema.conversationMembers.userId, userId)));
    await systemMessage(tx, fx, conv, ctx.user.id, { event: "removed", userIds: [userId] }, before);
    await emitConversation(tx, fx, conv.id, [userId]);
  });
}

/** Availability + custom status (shown next to your name). Kept for the phone's "me.status" and older callers — see status-actions.ts. */
export async function setMyStatusAction(input: StatusInput) {
  return setStatusAction(input);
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

// ───── Round 2: scheduled send, polls, edit history, translate, file links, custom emoji (web + phone) ─────

/** Schedule a text message: when = "30m" | "tomorrow" | "monday" | "local:YYYY-MM-DDTHH:mm" (my time zone) | ISO. */
export async function scheduleMessageAction(input: { conversationId: string; body: string; when: string; threadRootId?: string | null }) {
  const { scheduleMessage } = await import("@connect/db/chat");
  return chatAction(({ tx, fx, ctx }) => scheduleMessage(tx, fx, { conversationId: String(input.conversationId), authorId: ctx.user.id, body: String(input.body ?? ""), when: String(input.when ?? ""), threadRootId: input.threadRootId ? String(input.threadRootId) : null }));
}
/** My scheduled messages (waiting + recently failed), optionally for one conversation. */
export async function myScheduledAction(conversationId?: string | null) {
  const { listScheduled } = await import("@connect/db/chat");
  return chatAction(({ tx, ctx }) => listScheduled(tx, ctx.org.id, ctx.user.id, { conversationId: conversationId ? String(conversationId) : undefined }));
}
export async function updateScheduledAction(id: string, patch: { body?: string; when?: string }) {
  const { updateScheduled } = await import("@connect/db/chat");
  return chatAction(({ tx, fx, ctx }) => updateScheduled(tx, fx, ctx.user.id, String(id), { body: patch?.body !== undefined ? String(patch.body) : undefined, when: patch?.when ? String(patch.when) : undefined }));
}
export async function cancelScheduledAction(id: string) {
  const { cancelScheduled } = await import("@connect/db/chat");
  return chatAction(({ tx, fx, ctx }) => cancelScheduled(tx, fx, ctx.user.id, String(id)));
}
export async function sendScheduledNowAction(id: string) {
  const { sendScheduledNow } = await import("@connect/db/chat");
  return chatAction(({ tx, fx, ctx }) => sendScheduledNow(tx, fx, ctx.user.id, String(id)));
}

/** New poll: 2–10 answers, optional several answers / anonymous / closing time (ISO). */
export async function createPollAction(input: { conversationId: string; question: string; options: string[]; multiple?: boolean; anonymous?: boolean; closesAt?: string | null }) {
  const { createPoll } = await import("@connect/db/chat");
  return chatAction(({ tx, fx, ctx }) =>
    createPoll(tx, fx, {
      conversationId: String(input.conversationId),
      authorId: ctx.user.id,
      question: String(input.question ?? ""),
      options: Array.isArray(input.options) ? input.options.map(String) : [],
      multiple: Boolean(input.multiple),
      anonymous: Boolean(input.anonymous),
      closesAt: input.closesAt ? String(input.closesAt) : null,
    }),
  );
}
/** My whole answer to a poll ([] takes my vote back). */
export async function votePollAction(pollId: string, optionIds: string[]) {
  const { votePoll } = await import("@connect/db/chat");
  return chatAction(({ tx, fx, ctx }) => votePoll(tx, fx, String(pollId), ctx.user.id, Array.isArray(optionIds) ? optionIds.map(String) : []));
}
export async function closePollAction(pollId: string) {
  const { closePoll } = await import("@connect/db/chat");
  return chatAction(({ tx, fx, ctx }) => closePoll(tx, fx, String(pollId), ctx.user.id, isAdminRole(ctx.role)));
}
/** My own answers (needed for anonymous polls, where the results don't list voters). */
export async function myPollVotesAction(pollId: string) {
  const { getPollForViewer } = await import("@connect/db/chat");
  return chatAction(({ tx, ctx }) => getPollForViewer(tx, String(pollId), ctx.user.id));
}

/** "edited" → every version of a message, newest first. */
export async function messageEditsAction(messageId: string) {
  const { listMessageEdits } = await import("@connect/db/chat");
  return chatAction(({ tx, ctx }) => listMessageEdits(tx, String(messageId), ctx.user.id));
}

/** Translate a message for me (not saved, nobody else sees it). Only when the AI key is set. */
export async function translateMessageAction(messageId: string, lang: string) {
  const { aiConfigured, translateText, TRANSLATE_LANGS } = await import("@/lib/translate");
  if (!aiConfigured()) return { ok: false as const, error: "Translation isn't set up on this server", status: 404 };
  const l = (Object.hasOwn(TRANSLATE_LANGS, lang) ? lang : "en") as keyof typeof TRANSLATE_LANGS;
  const r = await chatAction(async ({ tx, ctx }) => {
    const { readableConversation } = await import("@connect/db/chat");
    if (!/^[0-9a-f-]{36}$/i.test(String(messageId))) throw new ChatError("Message not found", 404);
    const m = await tx.query.messages.findFirst({ where: eq(schema.messages.id, String(messageId)) });
    if (!m || m.deletedAt || !m.body || !(await readableConversation(tx, m.conversationId, ctx.user.id))) throw new ChatError("Message not found", 404);
    const { rateLimit } = await import("@/lib/rate-limit");
    if (!(await rateLimit(`translate:${ctx.user.id}`, 30, 60)).ok) throw new ChatError("Too many translations — wait a minute", 429);
    // Mentions → names (the reader sees names; the AI never needs ids)
    const ids = [...m.body.matchAll(/<@([A-Za-z0-9_-]+)>/g)].map((x) => x[1]!);
    const people = ids.length ? await tx.select({ id: schema.users.id, name: schema.users.name, email: schema.users.email }).from(schema.users).where(inArray(schema.users.id, ids)) : [];
    const nm = new Map(people.map((p) => [p.id, p.name || p.email]));
    return m.body.replace(/<!team:[0-9a-f-]{36}\|([^>\n]{1,80})>/g, "@$1").replace(/<@([A-Za-z0-9_-]+)>/g, (_, id: string) => `@${nm.get(id) ?? "someone"}`);
  });
  if (!r.ok) return r;
  const t = await translateText(r.data, l);
  return t.ok ? { ok: true as const, data: { text: t.text, lang: l } } : { ok: false as const, error: t.error, status: 502 };
}

/** Phone: a 10-minute link to one file for the in-app browser (PDFs, voice messages). */
export async function fileLinkAction(attachmentId: string) {
  const { signFileLink } = await import("@/lib/file-links");
  return chatAction(async ({ tx, ctx }) => {
    const { readableConversation } = await import("@connect/db/chat");
    const id = String(attachmentId);
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ChatError("File not found", 404);
    const a = await tx.query.attachments.findFirst({ where: eq(schema.attachments.id, id) });
    if (!a || (!a.messageId && a.uploaderId !== ctx.user.id) || !(await readableConversation(tx, a.conversationId, ctx.user.id))) throw new ChatError("File not found", 404);
    return { url: await signFileLink(ctx.user.id, ctx.org.id, id) };
  });
}

/** Owners/admins: remove a custom emoji (old messages then show :name: as text). */
export async function deleteCustomEmojiAction(name: string) {
  const { deleteCustomEmoji } = await import("@connect/db/chat");
  const r = await chatAction(async ({ tx, ctx }) => {
    if (!isAdminRole(ctx.role)) throw new ChatError("Only owners and admins can remove emoji", 403);
    const key = await deleteCustomEmoji(tx, ctx.org.id, String(name));
    return { key, orgId: ctx.org.id, userId: ctx.user.id };
  });
  if (!r.ok) return r;
  const { removeFile } = await import("@/lib/storage");
  await removeFile(r.data.key).catch(() => {});
  await audit(getDb(), { organizationId: r.data.orgId, actorUserId: r.data.userId, action: "chat.emoji_deleted", targetType: "custom_emoji", targetId: String(name), data: { name: String(name) } });
  return { ok: true as const, data: null };
}
