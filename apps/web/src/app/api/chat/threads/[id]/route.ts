import { apiAuth } from "@/lib/access";
import { headers } from "next/headers";
import { and, eq, isNull } from "drizzle-orm";
import { schema, withOrg } from "@connect/db";
import { conversationUrl, isFollowingThread, loadThread, readableConversation } from "@connect/db/chat";
import { markThreadRead } from "@connect/db/home";
import { auth } from "@/lib/auth";
import { notificationsRead } from "@/lib/effects";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const { s, orgId } = a;
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: "not found" }, { status: 404 });
  const data = await withOrg(orgId, async (tx) => {
    const t = await loadThread(tx, id);
    if (!t || !(await readableConversation(tx, t.root.conversationId, s.user.id))) return null;
    await markThreadRead(tx, id, s.user.id); // Home "Threads you follow" counts replies since this
    // Mentions / replies / reactions in this thread are now seen: clear them from the bell and Activity
    const seen = await tx
      .update(schema.notifications)
      .set({ readAt: new Date() })
      .where(and(eq(schema.notifications.userId, s.user.id), isNull(schema.notifications.readAt), eq(schema.notifications.url, conversationUrl(t.root.conversationId, id))))
      .returning({ id: schema.notifications.id });
    return { ...t, following: await isFollowingThread(tx, id, s.user.id), seen: seen.length };
  });
  // Thread opened: its mentions no longer count on the Chats badge / sidebar — re-check them on every device
  if (data) notificationsRead(s.user.id);
  return data ? Response.json(data) : Response.json({ error: "not found" }, { status: 404 });
}
