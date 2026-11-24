import { withOrg } from "@connect/db";
import { loadMessages, readableConversation } from "@connect/db/chat";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";

export const dynamic = "force-dynamic";

/** Older messages (?before=seq) or catch-up after a reconnect (?after=seq). */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const s = await auth.api.getSession({ headers: await headers() });
  const orgId = s?.session.activeOrganizationId;
  if (!s || !orgId) return Response.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  const url = new URL(req.url);
  const before = Number(url.searchParams.get("before")) || undefined;
  const after = Number(url.searchParams.get("after")) || undefined;
  const data = await withOrg(orgId, async (tx) => {
    if (!(await readableConversation(tx, id, s.user.id))) return null;
    return loadMessages(tx, id, { beforeSeq: before, afterSeq: after, limit: 50 });
  });
  if (!data) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json({ messages: data });
}
