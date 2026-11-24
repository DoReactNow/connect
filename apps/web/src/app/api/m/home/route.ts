import { getDb, isFeatureOn, withOrg } from "@connect/db";
import { channelsToCatchUp, dueToday, needsYou } from "@connect/db/home";
import { viewerFor } from "@connect/db/tasks";
import { apiAuth } from "@/lib/access";
import { userTimezone } from "@/lib/tasks";

export const dynamic = "force-dynamic";

/** Phone app Home tab (design board "Mobile · Home"): what needs me, tasks due today, channels to catch up. */
export async function GET() {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const db = getDb();
  const uid = a.s.user.id;
  const guest = a.role === "guest";
  const [leadsOn, tasksOn] = await Promise.all([isFeatureOn(db, a.orgId, "leads"), isFeatureOn(db, a.orgId, "tasks")]);
  const now = new Date();
  const data = await withOrg(a.orgId, async (tx) => {
    const v = await viewerFor(tx, a.orgId, uid, a.role);
    const tz = await userTimezone(tx, uid);
    return {
      tz,
      inbox: await needsYou(tx, a.orgId, v, { leadsOn: leadsOn && !guest, tasksOn, now }),
      due: tasksOn && !guest ? await dueToday(tx, a.orgId, v, tz, now) : [],
      channels: await channelsToCatchUp(tx, a.orgId, uid),
    };
  });
  return Response.json({
    tz: data.tz,
    inbox: data.inbox.map((i) => ({ kind: i.kind, key: i.key, at: i.at, actorId: i.actorId, actorName: i.actorName, action: i.action, context: i.context, body: i.body, url: i.url, late: i.late ?? false, taskId: i.taskId ?? null, leadId: i.leadId ?? null, conversationId: i.conversationId ?? null })),
    due: data.due.map((t) => ({ id: t.id, key: t.key, title: t.title, dueAt: t.dueAt, dueAllDay: t.dueAllDay, completedAt: t.completedAt, status: t.status })),
    channels: data.channels.map((c) => ({ id: c.id, name: c.name, kind: c.kind, unread: c.unread, mentions: c.mentions })),
  });
}
