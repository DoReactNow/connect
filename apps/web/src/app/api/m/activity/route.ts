import { withOrg } from "@connect/db";
import { ACTIVITY_TYPES, activityUnread, listActivity, type ActivityType } from "@connect/db/home";
import { apiAuth } from "@/lib/access";

export const dynamic = "force-dynamic";

/** Phone app Activity screen (design board "Mobile · Activity"): ?type=all|mentions|threads|dms|tasks|leads. */
export async function GET(req: Request) {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const t = new URL(req.url).searchParams.get("type") ?? "all";
  const type = (t in ACTIVITY_TYPES ? t : "all") as ActivityType;
  const { list, counts } = await withOrg(a.orgId, async (tx) => ({
    list: await listActivity(tx, a.orgId, a.s.user.id, { type, limit: 80 }),
    counts: await activityUnread(tx, a.orgId, a.s.user.id),
  }));
  return Response.json({
    items: list.rows.map((n) => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, url: n.url, read: Boolean(n.readAt), at: n.createdAt })),
    counts,
  });
}
