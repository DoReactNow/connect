import { headers } from "next/headers";
import { withOrg } from "@connect/db";
import { ensureDefaultChannels, listMyConversations } from "@connect/db/chat";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const s = await auth.api.getSession({ headers: await headers() });
  const orgId = s?.session.activeOrganizationId;
  if (!s || !orgId) return Response.json({ error: "unauthorized" }, { status: 401 });
  const conversations = await withOrg(orgId, async (tx) => {
    await ensureDefaultChannels(tx, orgId, s.user.id);
    return listMyConversations(tx, orgId, s.user.id);
  });
  return Response.json({ conversations });
}
