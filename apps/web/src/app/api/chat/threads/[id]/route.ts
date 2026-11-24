import { headers } from "next/headers";
import { withOrg } from "@connect/db";
import { loadThread, readableConversation } from "@connect/db/chat";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const s = await auth.api.getSession({ headers: await headers() });
  const orgId = s?.session.activeOrganizationId;
  if (!s || !orgId) return Response.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: "not found" }, { status: 404 });
  const data = await withOrg(orgId, async (tx) => {
    const t = await loadThread(tx, id);
    if (!t || !(await readableConversation(tx, t.root.conversationId, s.user.id))) return null;
    return t;
  });
  return data ? Response.json(data) : Response.json({ error: "not found" }, { status: 404 });
}
