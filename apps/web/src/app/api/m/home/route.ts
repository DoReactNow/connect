import { and, eq, gt, like } from "drizzle-orm";
import { getDb, isFeatureOn, schema, withOrg } from "@connect/db";
import { channelsToCatchUp, dueToday, followedThreads, needsYou, weekOf } from "@connect/db/home";
import { getDigestPrefs } from "@connect/db/home/digest";
import { permissionsOf } from "@connect/db/people";
import { viewerFor } from "@connect/db/tasks";
import { apiAuth } from "@/lib/access";
import { aiConfigured } from "@/lib/ai";
import { userTimezone } from "@/lib/tasks";
import { getTimePrefs } from "@/lib/time-prefs";

export const dynamic = "force-dynamic";

/**
 * Phone app Home tab (design board "Mobile · Home"): what needs me, tasks due today, channels to catch up — and, like
 * the website's Home (phone parity C1, 2026-12-09): this week's days with tasks due, threads I follow, whether AI
 * summaries are on, and my daily digest switches.
 */
export async function GET() {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const db = getDb();
  const uid = a.s.user.id;
  const guest = a.role === "guest";
  const [leadsFeature, tasksFeature, aiOn, perms] = await Promise.all([isFeatureOn(db, a.orgId, "leads"), isFeatureOn(db, a.orgId, "tasks"), isFeatureOn(db, a.orgId, "ai_summaries"), permissionsOf(db, a.orgId, uid)]);
  // Settings → Roles: no "Use tasks" = no tasks due / this week / reviews; no "Work on leads" = no lead items
  const tasksOn = tasksFeature && perms.has("use_tasks");
  const leadsOn = leadsFeature && perms.has("use_leads");
  const { weekStart } = await getTimePrefs(uid);
  const now = new Date();
  const showTasks = tasksOn && !guest;
  const data = await withOrg(a.orgId, async (tx) => {
    const v = await viewerFor(tx, a.orgId, uid, a.role);
    const tz = await userTimezone(tx, uid);
    // Catch up cards dismissed with ✕ stay hidden until the channel has newer messages (same as the website)
    const dismissed = new Set(
      (await tx.select({ k: schema.inboxSnoozes.itemKey }).from(schema.inboxSnoozes).where(and(eq(schema.inboxSnoozes.userId, uid), eq(schema.inboxSnoozes.organizationId, a.orgId), like(schema.inboxSnoozes.itemKey, "catchup:%"), gt(schema.inboxSnoozes.until, now)))).map((r) => r.k),
    );
    return {
      tz,
      inbox: await needsYou(tx, a.orgId, v, { leadsOn: leadsOn && !guest, tasksOn, now }),
      due: showTasks ? await dueToday(tx, a.orgId, v, tz, now) : [],
      week: showTasks ? await weekOf(tx, a.orgId, v, tz, 0, now, weekStart) : [],
      threads: await followedThreads(tx, a.orgId, uid),
      channels: (await channelsToCatchUp(tx, a.orgId, uid)).filter((c) => !dismissed.has(`catchup:${c.id}:${c.lastMessageAt?.getTime() ?? 0}`)),
    };
  });
  return Response.json({
    tz: data.tz,
    inbox: data.inbox.map((i) => ({ kind: i.kind, key: i.key, at: i.at, actorId: i.actorId, actorName: i.actorName, action: i.action, context: i.context, body: i.body, url: i.url, late: i.late ?? false, taskId: i.taskId ?? null, leadId: i.leadId ?? null, conversationId: i.conversationId ?? null })),
    due: data.due.map((t) => ({ id: t.id, key: t.key, title: t.title, dueAt: t.dueAt, dueAllDay: t.dueAllDay, completedAt: t.completedAt, status: t.status })),
    channels: data.channels.map((c) => ({ id: c.id, name: c.name, kind: c.kind, unread: c.unread, mentions: c.mentions, lastMessageAt: c.lastMessageAt?.getTime() ?? 0 })),
    week: data.week.map((d) => ({ start: d.start.toISOString(), count: d.count, tasks: d.tasks })),
    threads: data.threads,
    ai: aiOn && aiConfigured(),
    digest: await getDigestPrefs(db, a.orgId, uid),
  });
}
