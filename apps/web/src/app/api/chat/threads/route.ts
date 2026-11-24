import { withOrg } from "@connect/db";
import { followedThreads } from "@connect/db/home";
import { apiAuth } from "@/lib/access";

export const dynamic = "force-dynamic";

/** Chat list "Threads" chip: threads you follow that have new replies (same list as Home → Threads you follow). */
export async function GET() {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const threads = await withOrg(a.orgId, (tx) => followedThreads(tx, a.orgId, a.s.user.id, 30));
  return Response.json({ threads });
}
