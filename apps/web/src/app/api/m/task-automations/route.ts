import { asc, eq } from "drizzle-orm";
import { schema, withOrg } from "@connect/db";
import { apiAuth } from "@/lib/access";

export const dynamic = "force-dynamic";

/** Automations + task templates on the phone (group B6): same lists as /tasks/automations. Owners, admins, managers. */
export async function GET() {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  if (!["owner", "admin", "manager"].includes(a.role)) return Response.json({ error: "Only owners, admins and managers can manage automations" }, { status: 403 });
  const data = await withOrg(a.orgId, async (tx) => {
    const rules = await tx.select().from(schema.taskAutomations).where(eq(schema.taskAutomations.organizationId, a.orgId)).orderBy(asc(schema.taskAutomations.createdAt));
    const templates = await tx.select().from(schema.taskTemplates).where(eq(schema.taskTemplates.organizationId, a.orgId)).orderBy(asc(schema.taskTemplates.name));
    return {
      rules: rules.map((r) => ({ id: r.id, name: r.name, projectId: r.projectId, rule: r.rule, enabled: r.enabled, runs: r.runs })),
      templates: templates.map((t) => ({ id: t.id, name: t.name, projectId: t.projectId, data: t.data })),
    };
  });
  return Response.json(data);
}
