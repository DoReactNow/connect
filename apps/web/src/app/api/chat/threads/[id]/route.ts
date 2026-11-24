import { apiAuth } from "@/lib/access";
import { headers } from "next/headers";
import { withOrg } from "@connect/db";
import { isFollowingThread, loadThread, readableConversation } from "@connect/db/chat";
import { markThreadRead } from "@connect/db/home";
import { auth } from "@/lib/auth";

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
    return { ...t, following: await isFollowingThread(tx, id, s.user.id) };
  });
  return data ? Response.json(data) : Response.json({ error: "not found" }, { status: 404 });
}
