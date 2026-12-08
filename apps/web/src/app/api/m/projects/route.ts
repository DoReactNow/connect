import { and, eq, isNull, sql } from "drizzle-orm";
import { schema, withOrg } from "@connect/db";
import { listPins } from "@connect/db/pins";
import { viewerFor, visibleProjects, visibleTasks } from "@connect/db/tasks";
import { apiTasks, teamsAndPeople } from "@/lib/tasks";

export const dynamic = "force-dynamic";

/**
 * Phone Projects list (group B1): every project the person can see — archived ones too, marked — with open / done
 * counts, their ★ favourites (same list as the website's Tasks menu) and the teams for "Who can see it".
 */
export async function GET() {
  const a = await apiTasks(); // "Use tasks" (Settings → Roles), else 403
  if (a instanceof Response) return a;
  const data = await withOrg(a.orgId, async (tx) => {
    const v = await viewerFor(tx, a.orgId, a.s.user.id, a.role);
    const rows = await tx.select().from(schema.projects).where(and(eq(schema.projects.organizationId, a.orgId), visibleProjects(v)));
    const t = schema.tasks;
    const counts = await tx
      .select({ projectId: t.projectId, open: sql<number>`count(*) filter (where ${t.completedAt} is null)::int`, done: sql<number>`count(*) filter (where ${t.completedAt} is not null)::int` })
      .from(t)
      .where(and(eq(t.organizationId, a.orgId), isNull(t.deletedAt), visibleTasks(v)))
      .groupBy(t.projectId);
    const { teams } = await teamsAndPeople(tx, a.orgId, { userId: a.s.user.id, role: a.role });
    return {
      projects: rows
        .map((p) => {
          const c = counts.find((x) => x.projectId === p.id);
          return { id: p.id, name: p.name, description: p.description, color: p.color, visibility: p.visibility, teamId: p.teamId, archived: Boolean(p.archivedAt), channelId: p.channelId, open: c?.open ?? 0, done: c?.done ?? 0 };
        })
        .sort((x, y) => x.name.localeCompare(y.name)),
      favourites: await listPins(tx, a.orgId, a.s.user.id, "project"),
      teams: teams.map((x) => ({ id: x.id, name: x.name })),
      canCreate: a.perms.has("manage_projects"), // "Create and manage projects"
    };
  });
  return Response.json(data);
}
