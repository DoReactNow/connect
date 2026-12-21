/**
 * Polls (decision R2-2): a poll is a chat message (kind "card", data { type: "poll", pollId }) whose results ride in
 * the message payload (data.poll, see toPayloads). Every vote re-sends the message so open chats update live.
 * Call inside withOrg(orgId, …).
 */
import { cleanText } from "@connect/shared/moderation";
import { and, eq } from "drizzle-orm";
import * as schema from "../schema/index";
import type { Tx } from "../leads/core";
import { ChatError, emitMessageUpdate, getMembership, postRichMessage, readableConversation, requireMember, type ChatEffects } from "./core";

export const POLL_MIN_OPTIONS = 2;
export const POLL_MAX_OPTIONS = 10;
export const POLL_QUESTION_MAX = 300;
export const POLL_OPTION_MAX = 120;
/** A poll can stay open up to 30 days (or until its creator / an admin closes it). */
export const POLL_MAX_OPEN_MS = 30 * 864e5;

const UUID = /^[0-9a-f-]{36}$/i;
const clean = (s: unknown, max: number) => cleanText(String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max));

export type PollInput = { conversationId: string; authorId: string; question: string; options: string[]; multiple?: boolean; anonymous?: boolean; closesAt?: string | null; now?: Date };

/** Post a new poll in a conversation I'm a member of. Returns the poll message payload. */
export async function createPoll(tx: Tx, fx: ChatEffects, input: PollInput) {
  const now = input.now ?? new Date();
  const { conv } = await requireMember(tx, input.conversationId, input.authorId);
  const question = clean(input.question, POLL_QUESTION_MAX);
  if (!question) throw new ChatError("Write the question");
  const texts = (Array.isArray(input.options) ? input.options : []).map((o) => clean(o, POLL_OPTION_MAX)).filter(Boolean);
  const unique = [...new Map(texts.map((t) => [t.toLowerCase(), t])).values()];
  if (unique.length < POLL_MIN_OPTIONS) throw new ChatError(`Give at least ${POLL_MIN_OPTIONS} different answers`);
  if (unique.length > POLL_MAX_OPTIONS) throw new ChatError(`A poll can have up to ${POLL_MAX_OPTIONS} answers`);
  let closesAt: Date | null = null;
  if (input.closesAt) {
    const t = Date.parse(input.closesAt);
    if (Number.isNaN(t)) throw new ChatError("Pick when the poll closes");
    if (t < now.getTime() + 5 * 60_000) throw new ChatError("The closing time must be at least 5 minutes from now");
    if (t > now.getTime() + POLL_MAX_OPEN_MS) throw new ChatError("A poll can stay open up to 30 days");
    closesAt = new Date(t);
  }
  const options = unique.map((text, i) => ({ id: `o${i + 1}`, text }));
  const [poll] = await tx
    .insert(schema.polls)
    .values({ organizationId: conv.organizationId, conversationId: conv.id, question, options, multiple: Boolean(input.multiple), anonymous: Boolean(input.anonymous), closesAt, createdBy: input.authorId })
    .returning();
  const { msg } = await postRichMessage(tx, fx, { conversationId: conv.id, authorId: input.authorId, body: `📊 ${question}`, data: { type: "poll", pollId: poll!.id } });
  await tx.update(schema.polls).set({ messageId: msg.id }).where(eq(schema.polls.id, poll!.id));
  return (await emitMessageUpdate(tx, fx, msg.id))!;
}

async function pollFor(tx: Tx, pollId: string) {
  if (!UUID.test(pollId)) throw new ChatError("Poll not found", 404);
  const p = await tx.query.polls.findFirst({ where: eq(schema.polls.id, pollId) });
  if (!p || !p.messageId) throw new ChatError("Poll not found", 404);
  const m = await tx.query.messages.findFirst({ where: eq(schema.messages.id, p.messageId) });
  if (!m || m.deletedAt) throw new ChatError("Poll not found", 404);
  return p;
}

export const pollIsClosed = (p: { closedAt: Date | null; closesAt: Date | null }, now = new Date()) => Boolean(p.closedAt || (p.closesAt && p.closesAt.getTime() <= now.getTime()));

/** My answers to a poll (works for anonymous polls too — only I see mine). */
export async function myPollVotes(tx: Tx, pollId: string, userId: string) {
  const rows = await tx.select({ optionId: schema.pollVotes.optionId }).from(schema.pollVotes).where(and(eq(schema.pollVotes.pollId, pollId), eq(schema.pollVotes.userId, userId)));
  return rows.map((r) => r.optionId);
}

/** The poll for someone who can read the conversation: { pollId, messageId, myVotes }. Results are in the message. */
export async function getPollForViewer(tx: Tx, pollId: string, userId: string) {
  const p = await pollFor(tx, pollId);
  if (!(await readableConversation(tx, p.conversationId, userId))) throw new ChatError("Poll not found", 404);
  return { pollId: p.id, messageId: p.messageId!, myVotes: await myPollVotes(tx, p.id, userId) };
}

/**
 * Vote (or change my vote): `optionIds` is my whole answer — one option, several when the poll allows it, or none to
 * take my vote back. Re-sends the poll message to everyone.
 */
export async function votePoll(tx: Tx, fx: ChatEffects, pollId: string, userId: string, optionIds: string[], now = new Date()) {
  const p = await pollFor(tx, pollId);
  await requireMember(tx, p.conversationId, userId);
  if (pollIsClosed(p, now)) throw new ChatError("This poll is closed", 409);
  const valid = new Set(p.options.map((o) => o.id));
  const picked = [...new Set((Array.isArray(optionIds) ? optionIds : []).map(String))];
  if (picked.some((o) => !valid.has(o))) throw new ChatError("That answer isn't in the poll", 400);
  if (!p.multiple && picked.length > 1) throw new ChatError("Pick one answer");
  await tx.delete(schema.pollVotes).where(and(eq(schema.pollVotes.pollId, p.id), eq(schema.pollVotes.userId, userId)));
  if (picked.length) await tx.insert(schema.pollVotes).values(picked.map((optionId) => ({ organizationId: p.organizationId, pollId: p.id, userId, optionId })));
  const message = await emitMessageUpdate(tx, fx, p.messageId!);
  return { myVotes: picked, message };
}

/** Close a poll: its creator, a channel admin, or an org owner/admin. Votes stop; results stay. */
export async function closePoll(tx: Tx, fx: ChatEffects, pollId: string, userId: string, isOrgAdmin: boolean, now = new Date()) {
  const p = await pollFor(tx, pollId);
  const member = await getMembership(tx, p.conversationId, userId);
  if (!member) throw new ChatError("Poll not found", 404);
  if (p.createdBy !== userId && !isOrgAdmin && member.role !== "admin") throw new ChatError("Only the person who made the poll (or an admin) can close it", 403);
  if (!p.closedAt) await tx.update(schema.polls).set({ closedAt: p.closesAt && p.closesAt < now ? p.closesAt : now }).where(eq(schema.polls.id, p.id));
  return (await emitMessageUpdate(tx, fx, p.messageId!))!;
}
