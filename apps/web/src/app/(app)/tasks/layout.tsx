import { Suspense } from "react";
import { and, eq } from "drizzle-orm";
import { schema, withOrg } from "@connect/db";
import { taskPrefix, visibleProjects } from "@connect/db/tasks";
import { listPins } from "@connect/db/pins";
import { TaskDrawer } from "@/components/tasks/task-drawer";
import { TaskProvider } from "@/components/tasks/task-ui";
import { TasksShell } from "@/components/tasks/tasks-nav";
import { taskAccess } from "@/lib/permission-gates";
import { requireTasks, teamsAndPeople } from "@/lib/tasks";

export const dynamic = "force-dynamic";

export default async function TasksLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireTasks();
  const data = await withOrg(ctx.org.id, async (tx) => {
    const { people, teams } = await teamsAndPeople(tx, ctx.org.id, { userId: ctx.user.id, role: ctx.role });
    const projects = await tx.select().from(schema.projects).where(and(eq(schema.projects.organizationId, ctx.org.id), visibleProjects(ctx.viewer)));
    return { people, teams, projects, prefix: await taskPrefix(tx, ctx.org.id), favourites: await listPins(tx, ctx.org.id, ctx.user.id, "project") };
  });
  const me = data.people.find((p) => p.id === ctx.user.id) ?? { id: ctx.user.id, name: ctx.user.name || ctx.user.email, email: ctx.user.email, role: ctx.role };
  const projects = data.projects
    .map((p) => ({ id: p.id, name: p.name, color: p.color, visibility: p.visibility, teamId: p.teamId, archived: Boolean(p.archivedAt), channelId: p.channelId }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const access = taskAccess(ctx.perms); // Settings → Roles: New project, Automations, Manager dashboard
  return (
    <Suspense>
      <TaskProvider me={me} tz={ctx.tz} prefix={data.prefix} role={ctx.role} people={data.people} projects={projects} teams={data.teams.map((t) => ({ id: t.id, name: t.name }))}>
        <TasksShell access={access} favourites={data.favourites}>{children}</TasksShell>
        <TaskDrawer />
      </TaskProvider>
    </Suspense>
  );
}
