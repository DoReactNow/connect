import { audit, getDb, withOrg } from "@connect/db";
import { DASHBOARD_PERIODS, dashboardCsv, dashboardData, type DashboardPeriod } from "@connect/db/tasks";
import { requireTasks } from "@/lib/tasks";

export const dynamic = "force-dynamic";

/** Manager dashboard → Export CSV: the per-person numbers for the chosen period and project. */
export async function GET(req: Request) {
  const ctx = await requireTasks();
  if (!["owner", "admin", "manager"].includes(ctx.role)) return new Response("Not allowed", { status: 403 });
  const p = new URL(req.url).searchParams;
  const period = (p.get("period") && p.get("period")! in DASHBOARD_PERIODS ? p.get("period") : "week") as DashboardPeriod;
  const project = p.get("project");
  const projectId = project && /^[0-9a-f-]{36}$/i.test(project) ? project : null;
  const d = await withOrg(ctx.org.id, (tx) => dashboardData(tx, ctx.org.id, ctx.viewer, { period, projectId }));
  await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "tasks.dashboard_export", targetType: "dashboard", targetId: period, data: { projectId, people: d.people.length } });
  const day = new Date().toISOString().slice(0, 10);
  return new Response(dashboardCsv(d, DASHBOARD_PERIODS[period].label), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="manager-dashboard-${period}-${day}.csv"`, "cache-control": "no-store" },
  });
}
