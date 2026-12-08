import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { schema, withOrg } from "@connect/db";
import { visibleProjects } from "@connect/db/tasks";
import { ProjectView } from "@/components/tasks/project-view";
import { canChangeProject } from "@/lib/permission-gates";
import { requireTasks } from "@/lib/tasks";

export const dynamic = "force-dynamic";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await requireTasks();
  const data = await withOrg(ctx.org.id, async (tx) => {
    const [p] = await tx.select().from(schema.projects).where(and(eq(schema.projects.id, id), visibleProjects(ctx.viewer)));
    if (!p) return null;
    const members = await tx.select().from(schema.projectMembers).where(eq(schema.projectMembers.projectId, id));
    return { p, members };
  });
  if (!data) notFound();
  const { p, members } = data;
  const canAdmin = canChangeProject({ isOrgAdmin: ctx.isAdmin, isProjectAdmin: members.some((m) => m.userId === ctx.user.id && m.role === "admin"), isCreator: p.createdBy === ctx.user.id });
  return (
    <ProjectView
      project={{ id: p.id, name: p.name, description: p.description, color: p.color, visibility: p.visibility, teamId: p.teamId, archived: Boolean(p.archivedAt), channelId: p.channelId }}
      memberIds={members.map((m) => m.userId)}
      fields={p.fields}
      canAdmin={canAdmin}
    />
  );
}
