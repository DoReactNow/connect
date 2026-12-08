import { withOrg } from "@connect/db";
import { ACTIVITY_TYPES, activityUnread, listActivity, type ActivityType } from "@connect/db/home";
import { listMyReminders } from "@connect/db/chat";
import { apiAuth } from "@/lib/access";

export const dynamic = "force-dynamic";

/** Phone app Activity screen (design board "Mobile · Activity"): ?type=all|mentions|threads|dms|tasks|leads|reactions, ?unread=1 for unread only. */
export async function GET(req: Request) {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const t = new URL(req.url).searchParams.get("type") ?? "all";
  const type = (t in ACTIVITY_TYPES ? t : "all") as ActivityType;
  const unreadOnly = new URL(req.url).searchParams.get("unread") === "1";
  const { list, counts, reminders } = await withOrg(a.orgId, async (tx) => ({
    list: await listActivity(tx, a.orgId, a.s.user.id, { type, unreadOnly, limit: 80 }),
    counts: await activityUnread(tx, a.orgId, a.s.user.id),
    reminders: type === "all" ? await listMyReminders(tx, a.orgId, a.s.user.id) : [],
  }));
  return Response.json({
    items: list.rows.map((n) => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, url: n.url, read: Boolean(n.readAt), at: n.createdAt })),
    counts,
    // Pending "Remind me" reminders (additive): shown above the feed with Cancel
    reminders: reminders.map((r) => ({ id: r.id, label: r.label, authorName: r.authorName, where: r.where, text: r.text, url: r.url })),
  });
}
