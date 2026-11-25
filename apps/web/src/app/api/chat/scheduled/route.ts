import { apiAuth } from "@/lib/access";
import { withOrg } from "@connect/db";
import { listScheduled } from "@connect/db/chat";

export const dynamic = "force-dynamic";

/** My scheduled messages (waiting + failed in the last 7 days). ?conversationId= for one chat. */
export async function GET(req: Request) {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const conversationId = new URL(req.url).searchParams.get("conversationId") ?? undefined;
  const items = await withOrg(a.orgId, (tx) => listScheduled(tx, a.orgId, a.s.user.id, { conversationId }));
  return Response.json({ items });
}
