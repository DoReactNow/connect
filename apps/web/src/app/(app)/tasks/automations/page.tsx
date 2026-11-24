import { redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { schema, withOrg } from "@connect/db";
import { AutomationsView } from "@/components/tasks/automations-view";
import { TemplatesView } from "@/components/tasks/templates-view";
import { requireTasks } from "@/lib/tasks";

export const dynamic = "force-dynamic";

export default async function Automations() {
  const ctx = await requireTasks();
  if (!["owner", "admin", "manager"].includes(ctx.role)) redirect("/tasks");
  const { rows, templates, projects } = await withOrg(ctx.org.id, async (tx) => ({
    rows: await tx.select().from(schema.taskAutomations).where(eq(schema.taskAutomations.organizationId, ctx.org.id)).orderBy(asc(schema.taskAutomations.createdAt)),
    templates: await tx.select().from(schema.taskTemplates).where(eq(schema.taskTemplates.organizationId, ctx.org.id)).orderBy(asc(schema.taskTemplates.name)),
    projects: await tx.select({ id: schema.projects.id, name: schema.projects.name }).from(schema.projects).where(eq(schema.projects.organizationId, ctx.org.id)),
  }));
  return (
    <>
      <AutomationsView rules={rows.map((r) => ({ id: r.id, name: r.name, projectId: r.projectId, rule: r.rule, enabled: r.enabled, runs: r.runs }))} />
      <div className="mx-auto max-w-3xl">
        <TemplatesView templates={templates.map((t) => ({ id: t.id, name: t.name, project: projects.find((p) => p.id === t.projectId)?.name ?? null, checklist: t.data.checklist?.length ?? 0, review: !!t.data.requiresReview }))} />
      </div>
    </>
  );
}
