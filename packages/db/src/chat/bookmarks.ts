/**
 * Channel bookmarks: links pinned at the top of a conversation (like Slack bookmarks / Cliq chat tabs).
 * Members can add and reorder; only the person who added one, a channel admin or an org admin can rename or remove it.
 * Up to 20 per conversation; http(s) links only. Title defaults to a link preview we already have for that URL
 * in the conversation, else the host name. Members' screens update through the ChatBookmarksEvent realtime event.
 */
import { and, asc, count, desc, eq, sql } from "drizzle-orm";
import { ChatBookmarksEvent, rooms } from "@connect/shared";
import * as schema from "../schema/index";
import type { Tx } from "../leads/core";
import { ChatError, memberIdsOf, readableConversation, type ChatEffects } from "./core";

export const MAX_BOOKMARKS = 20;
export type Bookmark = { id: string; title: string; url: string; position: number; createdBy: string | null; createdAt: string };

/** A clean http(s) URL, or null. */
export function normalizeBookmarkUrl(raw: string): string | null {
  let s = String(raw ?? "").trim();
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (!u.hostname || u.username || u.password) return null;
    return u.toString().slice(0, 2000);
  } catch {
    return null;
  }
}

const clean = (t: string | null | undefined) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
const toBookmark = (r: typeof schema.channelBookmarks.$inferSelect): Bookmark => ({ id: r.id, title: r.title, url: r.url, position: r.position, createdBy: r.createdBy, createdAt: r.createdAt.toISOString() });

async function emit(tx: Tx, fx: ChatEffects, conversationId: string) {
  const ids = await memberIdsOf(tx, conversationId);
  if (ids.length) fx.emits.push({ rooms: ids.map(rooms.user), event: ChatBookmarksEvent, payload: { conversationId } });
}

async function requireReadable(tx: Tx, conversationId: string, userId: string) {
  const r = await readableConversation(tx, conversationId, userId);
  if (!r) throw new ChatError("Conversation not found", 404);
  return r;
}
async function requireMember(tx: Tx, conversationId: string, userId: string) {
  const r = await requireReadable(tx, conversationId, userId);
  if (!r.member) throw new ChatError("Join the channel first", 403);
  if (r.conv.archivedAt) throw new ChatError("This channel is archived", 409);
  return { conv: r.conv, member: r.member };
}

async function requireOwnBookmark(tx: Tx, id: string, userId: string, isOrgAdmin: boolean) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id))) throw new ChatError("Bookmark not found", 404);
  const b = await tx.query.channelBookmarks.findFirst({ where: eq(schema.channelBookmarks.id, id) });
  if (!b) throw new ChatError("Bookmark not found", 404);
  const { member } = await requireMember(tx, b.conversationId, userId);
  if (b.createdBy !== userId && !isOrgAdmin && member.role !== "admin") throw new ChatError("Only the person who added it or an admin can change this", 403);
  return b;
}

/** The conversation's bookmarks in order; canEdit = this person may rename / remove it. */
export async function listBookmarks(tx: Tx, conversationId: string, userId: string, isOrgAdmin = false): Promise<(Bookmark & { canEdit: boolean })[]> {
  const { conv, member } = await requireReadable(tx, conversationId, userId);
  const rows = await tx.select().from(schema.channelBookmarks).where(eq(schema.channelBookmarks.conversationId, conv.id)).orderBy(asc(schema.channelBookmarks.position), asc(schema.channelBookmarks.createdAt));
  const admin = isOrgAdmin || member?.role === "admin";
  return rows.map((r) => ({ ...toBookmark(r), canEdit: !!member && (admin || r.createdBy === userId) }));
}

/** A title for a link: a preview we already fetched for it in this conversation, else its host name. */
async function defaultTitle(tx: Tx, conversationId: string, url: string) {
  const hit = await tx
    .select({ title: sql<string | null>`${schema.messages.data} -> 'preview' ->> 'title'` })
    .from(schema.messages)
    .where(and(eq(schema.messages.conversationId, conversationId), sql`${schema.messages.data} -> 'preview' ->> 'url' = ${url}`))
    .orderBy(desc(schema.messages.createdAt))
    .limit(1);
  return clean(hit[0]?.title) || new URL(url).hostname.replace(/^www\./, "");
}

export async function addBookmark(tx: Tx, fx: ChatEffects, input: { conversationId: string; userId: string; url: string; title?: string | null }) {
  const { conv } = await requireMember(tx, String(input.conversationId), input.userId);
  const url = normalizeBookmarkUrl(input.url);
  if (!url) throw new ChatError("Enter a link that starts with http:// or https://");
  const [n] = await tx.select({ n: count() }).from(schema.channelBookmarks).where(eq(schema.channelBookmarks.conversationId, conv.id));
  if ((n?.n ?? 0) >= MAX_BOOKMARKS) throw new ChatError(`Up to ${MAX_BOOKMARKS} bookmarks per conversation — remove one first`, 409);
  const [last] = await tx.select({ p: sql<number>`coalesce(max(${schema.channelBookmarks.position}), -1)` }).from(schema.channelBookmarks).where(eq(schema.channelBookmarks.conversationId, conv.id));
  const title = clean(input.title) || (await defaultTitle(tx, conv.id, url));
  const [row] = await tx
    .insert(schema.channelBookmarks)
    .values({ organizationId: conv.organizationId, conversationId: conv.id, title, url, position: Number(last?.p ?? -1) + 1, createdBy: input.userId })
    .returning();
  await emit(tx, fx, conv.id);
  return toBookmark(row!);
}

export async function renameBookmark(tx: Tx, fx: ChatEffects, input: { id: string; userId: string; isOrgAdmin: boolean; title: string }) {
  const b = await requireOwnBookmark(tx, input.id, input.userId, input.isOrgAdmin);
  const title = clean(input.title);
  if (!title) throw new ChatError("Give the bookmark a name");
  await tx.update(schema.channelBookmarks).set({ title }).where(eq(schema.channelBookmarks.id, b.id));
  await emit(tx, fx, b.conversationId);
}

export async function removeBookmark(tx: Tx, fx: ChatEffects, input: { id: string; userId: string; isOrgAdmin: boolean }) {
  const b = await requireOwnBookmark(tx, input.id, input.userId, input.isOrgAdmin);
  await tx.delete(schema.channelBookmarks).where(eq(schema.channelBookmarks.id, b.id));
  await emit(tx, fx, b.conversationId);
}

/** New order for a conversation's bookmarks (ids in order; unknown ids are ignored, missing ones keep their relative order at the end). */
export async function reorderBookmarks(tx: Tx, fx: ChatEffects, input: { conversationId: string; userId: string; ids: string[] }) {
  const { conv } = await requireMember(tx, String(input.conversationId), input.userId);
  const rows = await tx.select().from(schema.channelBookmarks).where(eq(schema.channelBookmarks.conversationId, conv.id)).orderBy(asc(schema.channelBookmarks.position), asc(schema.channelBookmarks.createdAt));
  const want = (Array.isArray(input.ids) ? input.ids : []).map(String);
  const ordered = [...want.map((id) => rows.find((r) => r.id === id)).filter((r): r is (typeof rows)[number] => !!r), ...rows.filter((r) => !want.includes(r.id))];
  for (const [i, r] of ordered.entries()) if (r.position !== i) await tx.update(schema.channelBookmarks).set({ position: i }).where(eq(schema.channelBookmarks.id, r.id));
  await emit(tx, fx, conv.id);
}
