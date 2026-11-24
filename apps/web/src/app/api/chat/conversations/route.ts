import { apiAuth } from "@/lib/access";
import { headers } from "next/headers";
import { withOrg } from "@connect/db";
import { ensureDefaultChannels, listMyConversations } from "@connect/db/chat";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const { s, orgId } = a;
  const conversations = await withOrg(orgId, async (tx) => {
    await ensureDefaultChannels(tx, orgId, s.user.id);
    return listMyConversations(tx, orgId, s.user.id);
  });
  return Response.json({ conversations });
}
