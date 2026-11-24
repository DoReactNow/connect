import { redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { schema, withOrg } from "@connect/db";
import { AutomationsView } from "@/components/tasks/automations-view";
import { requireTasks } from "@/lib/tasks";

export const dynamic = "force-dynamic";

export default async function Automations() {
  const ctx = await requireTasks();
  if (!["owner", "admin", "manager"].includes(ctx.role)) redirect("/tasks");
  const rows = await withOrg(ctx.org.id, (tx) => tx.select().from(schema.taskAutomations).where(eq(schema.taskAutomations.organizationId, ctx.org.id)).orderBy(asc(schema.taskAutomations.createdAt)));
  return <AutomationsView rules={rows.map((r) => ({ id: r.id, name: r.name, projectId: r.projectId, rule: r.rule, enabled: r.enabled, runs: r.runs }))} />;
}
