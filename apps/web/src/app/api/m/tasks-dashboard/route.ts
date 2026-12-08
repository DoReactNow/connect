import { withOrg } from "@connect/db";
import { DASHBOARD_PERIODS, dashboardData, seesAll, viewerFor, type DashboardPeriod } from "@connect/db/tasks";
import { apiAuth } from "@/lib/access";

export const dynamic = "force-dynamic";

/** Manager dashboard on the phone (group B2): same numbers as /tasks/dashboard. Owners, admins and managers only. */
export async function GET(req: Request) {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  if (!["owner", "admin", "manager"].includes(a.role)) return Response.json({ error: "Only owners, admins and managers can see the dashboard" }, { status: 403 });
  const p = new URL(req.url).searchParams;
  const period = (p.get("period") && p.get("period")! in DASHBOARD_PERIODS ? p.get("period") : "week") as DashboardPeriod;
  const projectId = p.get("project") && /^[0-9a-f-]{36}$/i.test(p.get("project")!) ? p.get("project") : null;
  const data = await withOrg(a.orgId, async (tx) => {
    const v = await viewerFor(tx, a.orgId, a.s.user.id, a.role);
    const d = await dashboardData(tx, a.orgId, v, { period, projectId });
    // No email addresses: the phone doesn't show them, and some people hide theirs from non-admins
    return { ...d, people: d.people.map(({ email: _email, ...p }) => p), period, projectId, everyone: seesAll(v), periods: Object.entries(DASHBOARD_PERIODS).map(([id, x]) => ({ id, label: x.label, days: x.days })) };
  });
  return Response.json(data);
}
