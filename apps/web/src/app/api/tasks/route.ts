import { withOrg } from "@connect/db";
import { listTasks, viewerFor, type TaskFilter } from "@connect/db/tasks";
import { TASK_PRIORITIES, TASK_STATUSES, type TaskPriority, type TaskStatus } from "@connect/db/schema";
import { apiTasks } from "@/lib/tasks";

export const dynamic = "force-dynamic";

/** Task lists for views (My tasks, project, channel Tasks tab, …). */
export async function GET(req: Request) {
  const a = await apiTasks(); // "Use tasks" (Settings → Roles), else 403
  if (a instanceof Response) return a;
  const p = new URL(req.url).searchParams;
  const scope = p.get("scope") as TaskFilter["scope"];
  const statuses = (p.get("status") ?? "").split(",").filter((s): s is TaskStatus => TASK_STATUSES.includes(s as TaskStatus));
  const priority = TASK_PRIORITIES.includes(p.get("priority") as TaskPriority) ? (p.get("priority") as TaskPriority) : undefined;
  const doneDays = Number(p.get("doneDays") ?? 0);
  const tasks = await withOrg(a.orgId, async (tx) =>
    listTasks(tx, a.orgId, await viewerFor(tx, a.orgId, a.s.user.id, a.role), {
      scope: ["my", "assigned_by_me", "project", "conversation", "all", "review"].includes(scope ?? "") ? scope : "all",
      projectId: p.get("projectId") ?? undefined,
      conversationId: p.get("conversationId") ?? undefined,
      statuses: statuses.length ? statuses : undefined,
      assigneeId: p.get("assignee") ?? undefined,
      priority,
      label: p.get("label") ?? undefined,
      q: p.get("q") ?? undefined,
      includeDone: p.get("includeDone") === "1",
      doneSince: doneDays ? new Date(Date.now() - doneDays * 86400000) : undefined,
      dueFrom: p.get("from") ? new Date(p.get("from")!) : undefined,
      dueTo: p.get("to") ? new Date(p.get("to")!) : undefined,
    }),
  );
  return Response.json({ tasks });
}
