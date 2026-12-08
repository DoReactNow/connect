import { getDb, isFeatureOn, withOrg } from "@connect/db";
import { dashboardScope, dayBounds, lastActive, peopleStats } from "@connect/db/home";
import { hiddenEmailIds, officeCards } from "@connect/db/people";
import { apiAuth } from "@/lib/access";
import { userTimezone } from "@/lib/tasks";
import { getTimePrefs } from "@/lib/time-prefs";

export const dynamic = "force-dynamic";

/**
 * Team dashboard on the phone (phone parity C4, 2026-12-09): one row per person, same as /team. Managers see the
 * people in teams they manage; owners and admins see everyone.
 */
export async function GET() {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  if (!["owner", "admin", "manager"].includes(a.role)) return Response.json({ error: "Only owners, admins and managers can see the team dashboard" }, { status: 403 });
  const db = getDb();
  const leadsOn = await isFeatureOn(db, a.orgId, "leads");
  const uid = a.s.user.id;
  const { weekStart: ws } = await getTimePrefs(uid);
  const data = await withOrg(a.orgId, async (tx) => {
    const tz = await userTimezone(tx, uid);
    const { weekStart } = dayBounds(tz, new Date(), ws);
    const scope = await dashboardScope(tx, a.orgId, uid, a.role);
    const cards = await officeCards(tx, a.orgId, scope.userIds);
    const hidden = await hiddenEmailIds(tx, a.orgId, { userId: uid, role: a.role });
    return { scope, since: weekStart, stats: await peopleStats(tx, a.orgId, scope.userIds, { since: weekStart, leadsOn }), cards, hidden };
  });
  const active = await lastActive(db, a.orgId, data.scope.userIds);
  return Response.json({
    mode: data.scope.mode,
    since: data.since,
    leadsOn,
    // Emails people chose to hide stay hidden (managers aren't admins) — same as the website
    people: data.stats.map((s) => ({ ...s, email: data.hidden.has(s.userId) ? "" : s.email, ...(data.cards.get(s.userId) ?? { title: null, department: null, location: null }), lastActive: active.get(s.userId)?.toISOString() ?? null })),
  });
}
