"use server";

import { isAdminRole } from "@connect/db";
import { addBookmark, listBookmarks, removeBookmark, renameBookmark, reorderBookmarks } from "@connect/db/chat";
import { chatAction } from "@/lib/chat";

/** Channel bookmarks (links pinned at the top of a conversation) — web + phone (chat.bookmark* in /api/m/rpc). */
export async function listBookmarksAction(conversationId: string) {
  return chatAction(({ tx, ctx }) => listBookmarks(tx, String(conversationId), ctx.user.id, isAdminRole(ctx.role)));
}
export async function addBookmarkAction(input: { conversationId: string; url: string; title?: string | null }) {
  return chatAction(({ tx, fx, ctx }) => addBookmark(tx, fx, { conversationId: String(input?.conversationId), url: String(input?.url ?? ""), title: input?.title ?? null, userId: ctx.user.id }));
}
export async function renameBookmarkAction(id: string, title: string) {
  return chatAction(({ tx, fx, ctx }) => renameBookmark(tx, fx, { id: String(id), title: String(title ?? ""), userId: ctx.user.id, isOrgAdmin: isAdminRole(ctx.role) }));
}
export async function removeBookmarkAction(id: string) {
  return chatAction(({ tx, fx, ctx }) => removeBookmark(tx, fx, { id: String(id), userId: ctx.user.id, isOrgAdmin: isAdminRole(ctx.role) }));
}
export async function reorderBookmarksAction(conversationId: string, ids: string[]) {
  return chatAction(({ tx, fx, ctx }) => reorderBookmarks(tx, fx, { conversationId: String(conversationId), ids: Array.isArray(ids) ? ids.map(String) : [], userId: ctx.user.id }));
}
