import { and, eq, inArray } from "drizzle-orm";
import { schema, type Tx } from "@connect/db";
import { TASK_PRIORITIES, TASK_STATUSES, type TaskPriority, type TaskStatus } from "@connect/db/schema";
import { createTask, listTasks, newTaskEffects, taskPrefix, TaskError, type Viewer } from "@connect/db/tasks";
import { runTaskEffects } from "@/lib/effects";
import { jsonBody, str, v1 } from "@/lib/api-v1";

export const dynamic = "force-dynamic";

/** An API key sees every task in its organisation, like an admin. */
const keyViewer: Viewer = { userId: "", role: "admin", managedTeamIds: [], teamIds: [], orgHasTeams: false };

/** GET /api/v1/tasks?status=todo,in_progress&assignee=email&limit=50 (scope tasks:read). */
export async function GET(req: Request) {
  return v1(
    req,
    "tasks:read",
    async ({ tx, orgId }) => {
      const u = new URL(req.url);
      const statuses = (u.searchParams.get("status") ?? "").split(",").filter((s): s is TaskStatus => (TASK_STATUSES as readonly string[]).includes(s));
      const assignee = u.searchParams.get("assignee");
      let assigneeId: string | undefined;
      if (assignee) {
        const [m] = await memberIdsFor(tx, orgId, [assignee]);
        if (!m) return { tasks: [] };
        assigneeId = m;
      }
      const limit = Math.min(Math.max(Number(u.searchParams.get("limit") ?? 50) || 50, 1), 200);
      const rows = await listTasks(tx, orgId, keyViewer, { scope: "all", statuses: statuses.length ? statuses : undefined, includeDone: statuses.includes("done") || u.searchParams.get("includeDone") === "1", assigneeId, limit });
      return {
        tasks: rows.map((t) => ({ id: t.id, key: t.key, title: t.title, status: t.status, priority: t.priority, projectId: t.projectId, assigneeIds: t.assigneeIds, dueAt: t.dueAt, labels: t.labels })),
      };
    },
    { feature: "tasks" },
  );
}

/** Emails or user ids → ids of members of this organisation. */
async function memberIdsFor(tx: Tx, orgId: string, refs: string[]) {
  if (!refs.length) return [];
  const emails = refs.filter((r) => r.includes("@")).map((r) => r.toLowerCase());
  const ids = refs.filter((r) => !r.includes("@"));
  const rows = await tx
    .select({ id: schema.users.id, email: schema.users.email })
    .from(schema.members)
    .innerJoin(schema.users, eq(schema.users.id, schema.members.userId))
    .where(and(eq(schema.members.organizationId, orgId), inArray(schema.users.id, [...ids, "-"])));
  const byEmail = emails.length
    ? await tx
        .select({ id: schema.users.id })
        .from(schema.members)
        .innerJoin(schema.users, eq(schema.users.id, schema.members.userId))
        .where(and(eq(schema.members.organizationId, orgId), inArray(schema.users.email, emails)))
    : [];
  return [...new Set([...rows.map((r) => r.id), ...byEmail.map((r) => r.id)])];
}

/**
 * POST /api/v1/tasks (scope tasks:write)
 * Body: { "title": "...", "description"?: "...", "assignees"?: ["ravi@x.com" | userId], "dueAt"?: ISO date,
 *         "priority"?: "urgent|high|medium|low|none", "projectId"?: uuid, "labels"?: ["ci"] }
 */
export async function POST(req: Request) {
  return v1(
    req,
    "tasks:write",
    async ({ tx, orgId, key, after }) => {
      const b = await jsonBody(req);
      const title = str(b.title, 300);
      if (!title) throw new TaskError('"title" is required');
      const refs = Array.isArray(b.assignees) ? b.assignees.filter((x): x is string => typeof x === "string").slice(0, 20) : [];
      const assigneeIds = await memberIdsFor(tx, orgId, refs);
      if (assigneeIds.length < refs.length) throw new TaskError("An assignee isn't a member of this organisation");
      const dueAt = typeof b.dueAt === "string" ? new Date(b.dueAt) : null;
      if (dueAt && Number.isNaN(dueAt.getTime())) throw new TaskError('"dueAt" must be an ISO date like 2026-12-01T18:00:00+05:30');
      const priority = typeof b.priority === "string" && (TASK_PRIORITIES as readonly string[]).includes(b.priority) ? (b.priority as TaskPriority) : undefined;
      const projectId = typeof b.projectId === "string" && /^[0-9a-f-]{36}$/i.test(b.projectId) ? b.projectId : null;
      const fx = newTaskEffects();
      const task = await createTask(tx, fx, orgId, { id: "", label: `API · ${key.name}` }, {
        title,
        description: str(b.description, 20_000) ?? null,
        assigneeIds,
        dueAt,
        priority,
        projectId,
        labels: Array.isArray(b.labels) ? b.labels.filter((x): x is string => typeof x === "string") : undefined,
      });
      after(() => runTaskEffects(fx));
      const prefix = await taskPrefix(tx, orgId);
      return { task: { id: task.id, key: `${prefix}-${task.number}`, title: task.title, status: task.status, priority: task.priority, assigneeIds, dueAt: task.dueAt, url: `/tasks?t=${prefix}-${task.number}` } };
    },
    { feature: "tasks" },
  );
}
