import { and, asc, eq, isNull } from "drizzle-orm";
import { schema, withOrg } from "@connect/db";
import { taskPrefix, viewerFor, visibleProjects } from "@connect/db/tasks";
import { apiTasks, teamsAndPeople, userTimezone } from "@/lib/tasks";

export const dynamic = "force-dynamic";

/** What task screens outside /tasks (chat) need: people, projects, time zone, prefix, templates. */
export async function GET() {
  const a = await apiTasks(); // "Use tasks" (Settings → Roles), else 403
  if (a instanceof Response) return a;
  const data = await withOrg(a.orgId, async (tx) => {
    const v = await viewerFor(tx, a.orgId, a.s.user.id, a.role);
    const { people, teams } = await teamsAndPeople(tx, a.orgId, { userId: a.s.user.id, role: a.role });
    const projects = await tx.select().from(schema.projects).where(and(eq(schema.projects.organizationId, a.orgId), isNull(schema.projects.archivedAt), visibleProjects(v))).orderBy(asc(schema.projects.name));
    const templates = await tx.select().from(schema.taskTemplates).where(eq(schema.taskTemplates.organizationId, a.orgId)).orderBy(asc(schema.taskTemplates.name));
    return {
      me: people.find((p) => p.id === a.s.user.id) ?? { id: a.s.user.id, name: a.s.user.name || a.s.user.email, email: a.s.user.email, role: a.role },
      role: a.role,
      tz: await userTimezone(tx, a.s.user.id),
      prefix: await taskPrefix(tx, a.orgId),
      people,
      teams: teams.map((t) => ({ id: t.id, name: t.name })),
      projects: projects.map((p) => ({ id: p.id, name: p.name, color: p.color, visibility: p.visibility, teamId: p.teamId, archived: false, channelId: p.channelId })),
      templates: templates.map((t) => ({ id: t.id, name: t.name, data: t.data })),
    };
  });
  return Response.json(data);
}
