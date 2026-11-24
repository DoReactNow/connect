import { Suspense } from "react";
import { and, eq } from "drizzle-orm";
import { schema, withOrg } from "@connect/db";
import { taskPrefix, visibleProjects } from "@connect/db/tasks";
import { TaskDrawer } from "@/components/tasks/task-drawer";
import { TaskProvider } from "@/components/tasks/task-ui";
import { TasksNav } from "@/components/tasks/tasks-nav";
import { requireTasks, teamsAndPeople } from "@/lib/tasks";

export const dynamic = "force-dynamic";

export default async function TasksLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireTasks();
  const data = await withOrg(ctx.org.id, async (tx) => {
    const { people, teams } = await teamsAndPeople(tx, ctx.org.id);
    const projects = await tx.select().from(schema.projects).where(and(eq(schema.projects.organizationId, ctx.org.id), visibleProjects(ctx.viewer)));
    return { people, teams, projects, prefix: await taskPrefix(tx, ctx.org.id) };
  });
  const me = data.people.find((p) => p.id === ctx.user.id) ?? { id: ctx.user.id, name: ctx.user.name || ctx.user.email, email: ctx.user.email, role: ctx.role };
  const projects = data.projects
    .map((p) => ({ id: p.id, name: p.name, color: p.color, visibility: p.visibility, teamId: p.teamId, archived: Boolean(p.archivedAt), channelId: p.channelId }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const canManage = ["owner", "admin", "manager"].includes(ctx.role);
  return (
    <Suspense>
      <TaskProvider me={me} tz={ctx.tz} prefix={data.prefix} role={ctx.role} people={data.people} projects={projects} teams={data.teams.map((t) => ({ id: t.id, name: t.name }))}>
        <div className="fixed inset-x-0 top-14 bottom-0 z-0 grid grid-cols-1 bg-bg md:top-0 md:left-16 md:grid-cols-[240px_1fr] md:gap-3 md:p-3">
          <TasksNav canManage={canManage} />
          <div className="min-h-0 overflow-y-auto bg-surface p-4 sm:p-6 md:rounded-2xl md:border md:border-border">{children}</div>
        </div>
        <TaskDrawer />
      </TaskProvider>
    </Suspense>
  );
}
