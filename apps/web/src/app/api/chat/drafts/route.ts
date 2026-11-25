import { apiAuth } from "@/lib/access";
import { withOrg } from "@connect/db";
import { listDrafts } from "@connect/db/chat";

export const dynamic = "force-dynamic";

/** My unsent drafts (web + phone message boxes fill themselves from this). */
export async function GET() {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const drafts = await withOrg(a.orgId, (tx) => listDrafts(tx, a.orgId, a.s.user.id));
  return Response.json({ drafts });
}
