import { withOrg } from "@connect/db";
import { taskDetail, viewerFor } from "@connect/db/tasks";
import { apiTasks } from "@/lib/tasks";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ key: string }> }) {
  const a = await apiTasks(); // "Use tasks" (Settings → Roles), else 403
  if (a instanceof Response) return a;
  const { key } = await ctx.params;
  const d = await withOrg(a.orgId, async (tx) => taskDetail(tx, a.orgId, await viewerFor(tx, a.orgId, a.s.user.id, a.role), decodeURIComponent(key)));
  return d ? Response.json(d) : Response.json({ error: "not found" }, { status: 404 });
}
