import { and, eq } from "drizzle-orm";
import { schema, withOrg } from "@connect/db";
import { viewerFor, visibleProjects } from "@connect/db/tasks";
import { canChangeProject } from "@/lib/permission-gates";
import { apiTasks } from "@/lib/tasks";

export const dynamic = "force-dynamic";

/** One project for the phone (group B1): details, members, custom fields, and whether you can change or archive it. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const a = await apiTasks(); // "Use tasks" (Settings → Roles), else 403
  if (a instanceof Response) return a;
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: "not found" }, { status: 404 });
  const data = await withOrg(a.orgId, async (tx) => {
    const v = await viewerFor(tx, a.orgId, a.s.user.id, a.role);
    const [p] = await tx.select().from(schema.projects).where(and(eq(schema.projects.id, id), eq(schema.projects.organizationId, a.orgId), visibleProjects(v)));
    if (!p) return null;
    const members = await tx.select().from(schema.projectMembers).where(eq(schema.projectMembers.projectId, id));
    const isAdmin = ["owner", "admin"].includes(a.role);
    return {
      project: { id: p.id, name: p.name, description: p.description, color: p.color, visibility: p.visibility, teamId: p.teamId, archived: Boolean(p.archivedAt), channelId: p.channelId },
      memberIds: members.map((m) => m.userId),
      fields: p.fields,
      // Same rule as the website's project page: org owners/admins, project admins, or whoever made it
      canAdmin: canChangeProject({ isOrgAdmin: isAdmin, isProjectAdmin: members.some((m) => m.userId === a.s.user.id && m.role === "admin"), isCreator: p.createdBy === a.s.user.id }),
    };
  });
  return data ? Response.json(data) : Response.json({ error: "not found" }, { status: 404 });
}
