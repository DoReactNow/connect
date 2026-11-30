import { apiAuth } from "@/lib/access";
import { eq } from "drizzle-orm";
import { schema, withOrg } from "@connect/db";
import { loadMessages, markConversationNotificationsRead, readableConversation } from "@connect/db/chat";
import { notificationsRead } from "@/lib/effects";

export const dynamic = "force-dynamic";

/**
 * Older messages (?before=seq) or catch-up after a reconnect (?after=seq).
 * The first page also says how far each member has read (`readSeqs`, for the phone's "Read" ticks and "New" divider)
 * and how many members there are — additive fields, the website ignores them.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const { s, orgId } = a;
  const { id } = await ctx.params;
  const url = new URL(req.url);
  const before = Number(url.searchParams.get("before")) || undefined;
  const after = Number(url.searchParams.get("after")) || undefined;
  const data = await withOrg(orgId, async (tx) => {
    const r = await readableConversation(tx, id, s.user.id);
    if (!r) return null;
    const messages = await loadMessages(tx, id, { beforeSeq: before, afterSeq: after, limit: 50 });
    if (before || after) return { messages };
    const seen = await markConversationNotificationsRead(tx, s.user.id, id);
    const members = await tx.select({ userId: schema.conversationMembers.userId, lastReadSeq: schema.conversationMembers.lastReadSeq }).from(schema.conversationMembers).where(eq(schema.conversationMembers.conversationId, id));
    // joined/muted/kind: the phone shows "Join #channel" instead of the message box, and Mute/Unmute in the menu
    return { messages, readSeqs: Object.fromEntries(members.map((m) => [m.userId, Number(m.lastReadSeq)])), memberCount: members.length, memberIds: members.map((m) => m.userId), joined: !!r.member, myRole: r.member?.role ?? null, muted: !!r.member?.muted, kind: r.conv.kind, name: r.conv.name, seen };
  });
  if (!data) return Response.json({ error: "not found" }, { status: 404 });
  if ("seen" in data && data.seen) notificationsRead(s.user.id); // phone bell / Activity counts drop straight away
  return Response.json(data);
}
