/**
 * Task actions shared by the web app and the worker. Database only; side effects are collected in TaskEffects.
 * User actions run inside withOrg(orgId, …) (tenant guard).
 */
import { cleanText } from "@connect/shared/moderation";
import { and, asc, count, desc, eq, gte, ilike, inArray, isNull, lt, or, sql, type SQL } from "drizzle-orm";
import { RealtimeEvent, rooms } from "@connect/shared";
import * as schema from "../schema/index";
import type { ChangeRequestType, Recurrence, TaskChangeRequest, TaskPriority, TaskStatus } from "../schema/tasks";
import { CHANGE_REQUEST_TYPES, TASK_PRIORITIES, TASK_STATUSES } from "../schema/tasks";
import type { Tx } from "../leads/core";
import { createNotification } from "../leads/core";
import { zonedParts, zonedTimeToUtc } from "../leads/shift";
import { MENTION_RE, plainText } from "../chat/text";
import { queueOutgoing } from "../integrations/outbox";

/** Outgoing webhooks (Settings → Integrations) for task.created / task.completed. */
async function outgoingTask(tx: Tx, event: "task.created" | "task.completed", task: Task, actor: Actor, assigneeIds: string[]) {
  const key = `${await taskPrefix(tx, task.organizationId)}-${task.number}`;
  await queueOutgoing(tx, task.organizationId, event, {
    task: { id: task.id, key, title: task.title, status: task.status, priority: task.priority, dueAt: task.dueAt?.toISOString() ?? null, assigneeIds, projectId: task.projectId, completedAt: task.completedAt?.toISOString() ?? null },
    actor: { id: actor.id || null, label: actor.label },
  });
}

export type Task = typeof schema.tasks.$inferSelect;

export interface TaskEffects {
  notifications: string[];
  emits: { rooms: string[]; event: string; payload: unknown }[];
  unfurl: string[];
  leadSync: string[]; // lead ids whose follow-up changed (sync back to the website)
}
export const newTaskEffects = (): TaskEffects => ({ notifications: [], emits: [], unfurl: [], leadSync: [] });

export class TaskError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export interface Actor {
  id: string;
  label: string;
}

/** Who is looking: decides which tasks they can see (decisions 2 + 6). */
export interface Viewer {
  userId: string;
  role: string; // org role
  managedTeamIds: string[]; // teams where they are "manager"
  teamIds: string[]; // all their teams
  orgHasTeams: boolean;
}

export async function viewerFor(tx: Tx, organizationId: string, userId: string, role: string): Promise<Viewer> {
  const rows = await tx.select({ teamId: schema.teamMembers.teamId, role: schema.teamMembers.role }).from(schema.teamMembers).where(and(eq(schema.teamMembers.organizationId, organizationId), eq(schema.teamMembers.userId, userId)));
  const [t] = await tx.select({ n: count() }).from(schema.teams).where(eq(schema.teams.organizationId, organizationId));
  return { userId, role, teamIds: rows.map((r) => r.teamId), managedTeamIds: rows.filter((r) => r.role === "manager").map((r) => r.teamId), orgHasTeams: (t?.n ?? 0) > 0 };
}

/** Sees every task: owners/admins; managers too while the organisation has no teams. */
export const seesAll = (v: Viewer) => v.role === "owner" || v.role === "admin" || (v.role === "manager" && (!v.orgHasTeams || !v.managedTeamIds.length));

/** SQL condition: tasks this viewer may see. */
export function visibleTasks(v: Viewer): SQL | undefined {
  if (seesAll(v)) return undefined;
  const t = schema.tasks;
  const me = v.userId;
  const conds: SQL[] = [
    eq(t.creatorId, me),
    eq(t.reviewerId, me),
    sql`exists (select 1 from task_assignees a where a.task_id = ${t.id} and a.user_id = ${me})`,
    sql`exists (select 1 from task_watchers w where w.task_id = ${t.id} and w.user_id = ${me})`,
    // projects: open to the org, or I'm a project member, or it belongs to one of my teams
    sql`exists (select 1 from projects p where p.id = ${t.projectId} and (
          p.visibility = 'org'
          or exists (select 1 from project_members pm where pm.project_id = p.id and pm.user_id = ${me})
          or (p.visibility = 'team' and p.team_id is not null and p.team_id in (select tm.team_id from team_members tm where tm.user_id = ${me}))))`,
  ];
  if (v.managedTeamIds.length) {
    // managers: anything assigned to people in their teams
    conds.push(sql`exists (select 1 from task_assignees a join team_members tm on tm.user_id = a.user_id
                    where a.task_id = ${t.id} and tm.team_id in (${sql.join(v.managedTeamIds.map((x) => sql`${x}::uuid`), sql`, `)}))`);
  }
  return or(...conds);
}

export async function canSeeTask(tx: Tx, v: Viewer, taskId: string) {
  const cond = visibleTasks(v);
  const rows = await tx.select({ id: schema.tasks.id }).from(schema.tasks).where(and(eq(schema.tasks.id, taskId), isNull(schema.tasks.deletedAt), cond)).limit(1);
  return rows.length > 0;
}

/** Projects a viewer can see (org-wide, member of, own team's; everything for admins). */
export function visibleProjects(v: Viewer): SQL | undefined {
  if (seesAll(v)) return undefined;
  const p = schema.projects;
  return or(
    eq(p.visibility, "org"),
    sql`exists (select 1 from project_members pm where pm.project_id = ${p.id} and pm.user_id = ${v.userId})`,
    and(eq(p.visibility, "team"), sql`${p.teamId} in (select tm.team_id from team_members tm where tm.user_id = ${v.userId})`),
  );
}

// ---------- helpers ----------

export async function taskPrefix(tx: Tx, organizationId: string) {
  const s = await tx.query.orgSettings.findFirst({ where: eq(schema.orgSettings.organizationId, organizationId) });
  return s?.taskPrefix ?? "T";
}
export const taskKey = (prefix: string, n: number) => `${prefix}-${n}`;
export const taskUrl = (prefix: string, n: number) => `/tasks?t=${taskKey(prefix, n)}`;

async function prefsMap(tx: Tx, organizationId: string, userIds: string[]) {
  if (!userIds.length) return new Map<string, typeof schema.notificationPrefs.$inferSelect>();
  const rows = await tx.select().from(schema.notificationPrefs).where(and(eq(schema.notificationPrefs.organizationId, organizationId), inArray(schema.notificationPrefs.userId, userIds)));
  return new Map(rows.map((r) => [r.userId, r]));
}

type PrefKey = "taskAssigned" | "taskDueSoon" | "taskOverdue" | "taskComments" | "taskReview";

/** Notify people (except the actor) who haven't switched this kind off. */
export async function notifyTask(
  tx: Tx,
  fx: TaskEffects,
  task: Task,
  userIds: string[],
  n: { pref: PrefKey; kind: string; title: string; body?: string | null; priority?: "normal" | "high"; actorId?: string | null },
  exceptUserId?: string | null,
) {
  const ids = [...new Set(userIds)].filter((u) => u && u !== exceptUserId);
  if (!ids.length) return;
  const prefs = await prefsMap(tx, task.organizationId, ids);
  const prefix = await taskPrefix(tx, task.organizationId);
  for (const uid of ids) {
    const p = prefs.get(uid);
    if (p && p[n.pref] === false) continue;
    // actorId: who caused it (Activity shows their avatar). The actor is the person left out, unless told otherwise.
    const row = {
      organizationId: task.organizationId,
      userId: uid,
      kind: n.kind,
      priority: n.priority ?? "normal",
      title: n.title,
      body: n.body ?? `${taskKey(prefix, task.number)} · ${task.title}`,
      url: taskUrl(prefix, task.number),
      actorId: n.actorId !== undefined ? n.actorId : exceptUserId || null,
    };
    fx.notifications.push(await createNotification(tx, row));
  }
}

async function addActivity(tx: Tx, task: Pick<Task, "id" | "organizationId">, actor: Actor | null, type: string, data?: Record<string, unknown>) {
  await tx.insert(schema.taskActivity).values({ organizationId: task.organizationId, taskId: task.id, actorId: actor?.id || null, actorLabel: actor?.label ?? "JD Connect", type, data });
}

function changed(fx: TaskEffects, task: Pick<Task, "id" | "organizationId">) {
  fx.emits.push({ rooms: [rooms.org(task.organizationId)], event: RealtimeEvent.TaskChanged, payload: { id: task.id } });
}

async function assigneesOf(tx: Tx, taskId: string) {
  return (await tx.select({ u: schema.taskAssignees.userId }).from(schema.taskAssignees).where(eq(schema.taskAssignees.taskId, taskId))).map((r) => r.u);
}
async function watchersOf(tx: Tx, taskId: string) {
  return (await tx.select({ u: schema.taskWatchers.userId }).from(schema.taskWatchers).where(eq(schema.taskWatchers.taskId, taskId))).map((r) => r.u);
}

async function validMembers(tx: Tx, organizationId: string, ids: string[]) {
  if (!ids.length) return [];
  const rows = await tx.select({ u: schema.members.userId }).from(schema.members).where(and(eq(schema.members.organizationId, organizationId), inArray(schema.members.userId, [...new Set(ids)])));
  return rows.map((r) => r.u);
}

async function names(tx: Tx, ids: string[]) {
  if (!ids.length) return new Map<string, string>();
  const rows = await tx.select({ id: schema.users.id, name: schema.users.name, email: schema.users.email }).from(schema.users).where(inArray(schema.users.id, ids));
  return new Map(rows.map((r) => [r.id, r.name || r.email]));
}

// ---------- create / update ----------

export interface TaskInput {
  title?: string;
  description?: string | null;
  projectId?: string | null;
  parentId?: string | null;
  assigneeIds?: string[];
  reviewerId?: string | null;
  requiresReview?: boolean;
  priority?: TaskPriority;
  status?: TaskStatus;
  dueAt?: Date | null;
  dueAllDay?: boolean;
  dueTz?: string | null;
  startAt?: Date | null;
  labels?: string[];
  recurrence?: Recurrence | null;
  customValues?: Record<string, unknown>;
  estimateMinutes?: number | null;
  loggedMinutes?: number;
}

const minutes = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? null : Math.max(0, Math.min(100_000, Math.round(n))));

function cleanLabels(ls: string[] | undefined) {
  return [...new Set((ls ?? []).map((l) => l.trim().toLowerCase().replace(/\s+/g, "-")).filter((l) => l && l.length <= 30))].slice(0, 10);
}

export async function createTask(
  tx: Tx,
  fx: TaskEffects,
  organizationId: string,
  actor: Actor,
  input: TaskInput & { title: string; checklist?: string[]; sourceMessageId?: string | null; sourceConversationId?: string | null; leadId?: string | null },
) {
  const title = cleanText(input.title.trim().slice(0, 300));
  if (!title) throw new TaskError("Give the task a title");
  if (input.priority && !TASK_PRIORITIES.includes(input.priority)) throw new TaskError("Unknown priority");
  if (input.projectId) {
    const p = await tx.query.projects.findFirst({ where: and(eq(schema.projects.id, input.projectId), eq(schema.projects.organizationId, organizationId)) });
    if (!p || p.archivedAt) throw new TaskError("Project not found", 404);
  }
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"tasknum:" + organizationId}))`);
  const [mx] = await tx.select({ n: sql<number>`coalesce(max(${schema.tasks.number}), 0)`.mapWith(Number) }).from(schema.tasks).where(eq(schema.tasks.organizationId, organizationId));
  const assignees = await validMembers(tx, organizationId, input.assigneeIds ?? []);
  const reviewer = input.reviewerId ? (await validMembers(tx, organizationId, [input.reviewerId]))[0] ?? null : null;
  const [task] = await tx
    .insert(schema.tasks)
    .values({
      organizationId,
      number: (mx?.n ?? 0) + 1,
      projectId: input.projectId ?? null,
      parentId: input.parentId ?? null,
      title,
      description: cleanText(input.description?.slice(0, 20000) ?? "") || null,
      status: input.status && TASK_STATUSES.includes(input.status) ? input.status : "todo",
      priority: input.priority ?? "none",
      dueAt: input.dueAt ?? null,
      dueAllDay: Boolean(input.dueAllDay),
      dueTz: input.dueTz ?? null,
      startAt: input.startAt ?? null,
      labels: cleanLabels(input.labels),
      requiresReview: Boolean(input.requiresReview || reviewer),
      reviewerId: reviewer,
      creatorId: actor.id || null,
      position: Date.now(),
      recurrence: input.recurrence ?? null,
      customValues: input.customValues ?? {},
      sourceMessageId: input.sourceMessageId ?? null,
      sourceConversationId: input.sourceConversationId ?? null,
      leadId: input.leadId ?? null,
    })
    .returning();
  if (assignees.length) await tx.insert(schema.taskAssignees).values(assignees.map((userId) => ({ organizationId, taskId: task!.id, userId })));
  if (actor.id) await tx.insert(schema.taskWatchers).values({ organizationId, taskId: task!.id, userId: actor.id }).onConflictDoNothing();
  const items = (input.checklist ?? []).map((t) => t.trim()).filter(Boolean).slice(0, 100);
  if (items.length) await tx.insert(schema.taskChecklist).values(items.map((text, i) => ({ organizationId, taskId: task!.id, text: text.slice(0, 500), position: i })));
  await addActivity(tx, task!, actor, "created", { assignees });
  const nm = await names(tx, [actor.id]);
  await notifyTask(tx, fx, task!, assignees, { pref: "taskAssigned", kind: "task.assigned", title: `${nm.get(actor.id) ?? actor.label} assigned you a task`, priority: task!.priority === "urgent" || task!.priority === "high" ? "high" : "normal" }, actor.id);
  changed(fx, task!);
  await outgoingTask(tx, "task.created", task!, actor, assignees);
  await runAutomations(tx, fx, task!, { type: "created" });
  if (assignees.length) await runAutomations(tx, fx, task!, { type: "assigned" });
  return task!;
}

export async function getTaskForUpdate(tx: Tx, id: string) {
  const rows = await tx.select().from(schema.tasks).where(and(eq(schema.tasks.id, id), isNull(schema.tasks.deletedAt))).for("update");
  return rows[0] ?? null;
}

/** Update fields (not status — use setStatus). Records history and notifies new assignees. */
export async function updateTask(tx: Tx, fx: TaskEffects, task: Task, actor: Actor, input: TaskInput) {
  const patch: Partial<typeof schema.tasks.$inferInsert> = {};
  const hist: [string, Record<string, unknown>][] = [];
  if (input.title !== undefined) {
    const t = cleanText(input.title.trim().slice(0, 300));
    if (!t) throw new TaskError("Give the task a title");
    if (t !== task.title) (patch.title = t), hist.push(["title", { from: task.title, to: t }]);
  }
  if (input.description !== undefined && (input.description || null) !== task.description) (patch.description = cleanText(input.description?.slice(0, 20000) ?? "") || null), hist.push(["description", {}]);
  if (input.priority !== undefined && input.priority !== task.priority) {
    if (!TASK_PRIORITIES.includes(input.priority)) throw new TaskError("Unknown priority");
    (patch.priority = input.priority), hist.push(["priority", { from: task.priority, to: input.priority }]);
  }
  if (input.projectId !== undefined && input.projectId !== task.projectId) {
    if (input.projectId) {
      const p = await tx.query.projects.findFirst({ where: and(eq(schema.projects.id, input.projectId), eq(schema.projects.organizationId, task.organizationId)) });
      if (!p || p.archivedAt) throw new TaskError("Project not found", 404);
    }
    (patch.projectId = input.projectId), hist.push(["project", { to: input.projectId }]);
  }
  if (input.dueAt !== undefined && (input.dueAt?.getTime() ?? null) !== (task.dueAt?.getTime() ?? null)) {
    patch.dueAt = input.dueAt;
    patch.dueSoonNotifiedAt = null;
    patch.overdueNotifiedAt = null;
    hist.push(["due", { to: input.dueAt?.toISOString() ?? null, allDay: input.dueAllDay ?? task.dueAllDay }]);
  }
  if (input.dueAllDay !== undefined) patch.dueAllDay = input.dueAllDay;
  if (input.dueTz !== undefined) patch.dueTz = input.dueTz;
  if (input.startAt !== undefined) patch.startAt = input.startAt;
  if (input.estimateMinutes !== undefined && minutes(input.estimateMinutes) !== task.estimateMinutes) (patch.estimateMinutes = minutes(input.estimateMinutes)), hist.push(["estimate", { to: minutes(input.estimateMinutes) }]);
  if (input.loggedMinutes !== undefined && (minutes(input.loggedMinutes) ?? 0) !== task.loggedMinutes) (patch.loggedMinutes = minutes(input.loggedMinutes) ?? 0), hist.push(["logged", { from: task.loggedMinutes, to: minutes(input.loggedMinutes) ?? 0 }]);
  if (input.labels !== undefined) patch.labels = cleanLabels(input.labels);
  if (input.recurrence !== undefined) (patch.recurrence = input.recurrence), hist.push(["repeat", { to: input.recurrence?.freq ?? null }]);
  if (input.customValues !== undefined) patch.customValues = { ...task.customValues, ...input.customValues };
  if (input.requiresReview !== undefined) patch.requiresReview = input.requiresReview;
  if (input.reviewerId !== undefined && input.reviewerId !== task.reviewerId) {
    const r = input.reviewerId ? (await validMembers(tx, task.organizationId, [input.reviewerId]))[0] ?? null : null;
    patch.reviewerId = r;
    if (r) patch.requiresReview = true;
    hist.push(["reviewer", { to: r }]);
  }
  if (input.parentId !== undefined && input.parentId !== task.parentId) {
    if (input.parentId === task.id) throw new TaskError("A task can't be its own subtask");
    patch.parentId = input.parentId;
  }
  let current = task;
  if (Object.keys(patch).length) [current] = (await tx.update(schema.tasks).set(patch).where(eq(schema.tasks.id, task.id)).returning()) as [Task];
  for (const [type, data] of hist) await addActivity(tx, task, actor, type, data);
  if (patch.dueAt !== undefined && !task.completedAt) {
    // Activity: "… changed the due date of a task", for the people on it
    const nm = await names(tx, [actor.id]);
    await notifyTask(tx, fx, current, await assigneesOf(tx, task.id), { pref: "taskAssigned", kind: "task.due_changed", title: `${nm.get(actor.id) ?? actor.label} ${patch.dueAt ? "changed the due date of a task" : "removed the due date of a task"}` }, actor.id);
  }

  if (input.assigneeIds !== undefined) {
    const before = await assigneesOf(tx, task.id);
    const after = await validMembers(tx, task.organizationId, input.assigneeIds);
    const added = after.filter((u) => !before.includes(u));
    const removed = before.filter((u) => !after.includes(u));
    if (removed.length) await tx.delete(schema.taskAssignees).where(and(eq(schema.taskAssignees.taskId, task.id), inArray(schema.taskAssignees.userId, removed)));
    if (added.length) await tx.insert(schema.taskAssignees).values(added.map((userId) => ({ organizationId: task.organizationId, taskId: task.id, userId }))).onConflictDoNothing();
    if (added.length || removed.length) {
      await addActivity(tx, task, actor, "assignees", { added, removed });
      const nm = await names(tx, [actor.id]);
      await notifyTask(tx, fx, current, added, { pref: "taskAssigned", kind: "task.assigned", title: `${nm.get(actor.id) ?? actor.label} assigned you a task` }, actor.id);
      if (added.length) await runAutomations(tx, fx, current, { type: "assigned" });
    }
  }
  if (current.leadId && patch.dueAt !== undefined) fx.leadSync.push(current.leadId);
  changed(fx, current);
  return current;
}

function nextOccurrence(due: Date, r: Recurrence, tz: string) {
  const p = zonedParts(due, tz);
  const n = Math.max(1, r.interval ?? 1);
  const at = (y: number, m: number, d: number) => zonedTimeToUtc(tz, y, m, d, p.hour, p.minute);
  const day = new Date(Date.UTC(p.year, p.month - 1, p.day));
  if (r.freq === "daily") day.setUTCDate(day.getUTCDate() + n);
  else if (r.freq === "weekly") day.setUTCDate(day.getUTCDate() + 7 * n);
  else if (r.freq === "monthly") day.setUTCMonth(day.getUTCMonth() + n);
  else {
    do day.setUTCDate(day.getUTCDate() + 1);
    while (day.getUTCDay() === 0 || day.getUTCDay() === 6);
  }
  return at(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate());
}

/**
 * Move a task to a status. With review on, "done" by anyone but the reviewer becomes "in review" and asks the
 * reviewer. The reviewer approves (done) or sends back with a reason (in progress).
 */
export async function setStatus(tx: Tx, fx: TaskEffects, task: Task, to: TaskStatus, actor: Actor, opts: { reason?: string; isAdmin?: boolean; timezone?: string } = {}) {
  if (!TASK_STATUSES.includes(to)) throw new TaskError("Unknown status");
  if (to === task.status) return task;
  const isReviewer = task.reviewerId === actor.id || (!task.reviewerId && opts.isAdmin);
  let target = to;
  if (to === "done" && task.requiresReview && !isReviewer) target = "in_review";
  if (task.status === "in_review" && to === "in_progress" && opts.reason !== undefined && !isReviewer) throw new TaskError("Only the reviewer can send a task back", 403);
  const [current] = (await tx
    .update(schema.tasks)
    .set({ status: target, completedAt: target === "done" ? new Date() : null, ...(target === "done" ? { changeRequest: null } : {}) })
    .where(eq(schema.tasks.id, task.id))
    .returning()) as [Task];
  const nm = await names(tx, [actor.id]);
  const who = nm.get(actor.id) ?? actor.label;
  const assignees = await assigneesOf(tx, task.id);

  if (target === "in_review") {
    await addActivity(tx, task, actor, "review_requested", {});
    const reviewers = task.reviewerId ? [task.reviewerId] : [];
    await notifyTask(tx, fx, current, reviewers, { pref: "taskReview", kind: "task.review", title: `${who} sent a task for your review`, priority: "high" }, actor.id);
  } else if (task.status === "in_review" && target === "in_progress" && opts.reason !== undefined) {
    await addActivity(tx, task, actor, "sent_back", { reason: opts.reason.slice(0, 1000) });
    await notifyTask(tx, fx, current, assignees, { pref: "taskReview", kind: "task.sent_back", title: `${who} sent a task back`, body: opts.reason.slice(0, 200) || null, priority: "high" }, actor.id);
  } else if (task.status === "in_review" && target === "done") {
    await addActivity(tx, task, actor, "approved", {});
    await notifyTask(tx, fx, current, assignees, { pref: "taskReview", kind: "task.approved", title: `${who} approved your task` }, actor.id);
  } else {
    await addActivity(tx, task, actor, "status", { from: task.status, to: target });
  }

  if (target === "done") {
    await outgoingTask(tx, "task.completed", current, actor, assignees);
    if (task.creatorId && !assignees.includes(task.creatorId)) await notifyTask(tx, fx, current, [task.creatorId], { pref: "taskAssigned", kind: "task.completed", title: `${who} completed a task` }, actor.id);
    // Repeat: create the next one
    if (task.recurrence && task.dueAt) {
      const due = nextOccurrence(task.dueAt, task.recurrence, task.dueTz ?? opts.timezone ?? "Asia/Kolkata");
      const items = await tx.select({ text: schema.taskChecklist.text }).from(schema.taskChecklist).where(eq(schema.taskChecklist.taskId, task.id)).orderBy(asc(schema.taskChecklist.position));
      const next = await createTask(tx, fx, task.organizationId, actor, {
        title: task.title, description: task.description, projectId: task.projectId, assigneeIds: assignees, reviewerId: task.reviewerId,
        requiresReview: task.requiresReview, priority: task.priority, dueAt: due, dueAllDay: task.dueAllDay, dueTz: task.dueTz, labels: task.labels,
        recurrence: task.recurrence, checklist: items.map((i) => i.text), customValues: task.customValues,
      });
      await tx.update(schema.tasks).set({ recurrenceFromId: task.id }).where(eq(schema.tasks.id, next.id));
      await tx.update(schema.tasks).set({ recurrence: null }).where(eq(schema.tasks.id, task.id)); // only the newest repeats
    }
    // Lead follow-up done → clear it on the lead
    if (task.leadId) {
      await tx.update(schema.leads).set({ followUpAt: null, followUpNotifiedAt: new Date() }).where(eq(schema.leads.id, task.leadId));
      fx.leadSync.push(task.leadId);
    }
    // Tasks waiting on this one: tell their people when nothing blocks them any more
    const waiting = await tx.select({ taskId: schema.taskDependencies.taskId }).from(schema.taskDependencies).where(eq(schema.taskDependencies.blockedById, task.id));
    for (const w of waiting) {
      const open = await tx
        .select({ n: count() })
        .from(schema.taskDependencies)
        .innerJoin(schema.tasks, eq(schema.tasks.id, schema.taskDependencies.blockedById))
        .where(and(eq(schema.taskDependencies.taskId, w.taskId), isNull(schema.tasks.completedAt)));
      if ((open[0]?.n ?? 0) === 0) {
        const wt = await tx.query.tasks.findFirst({ where: eq(schema.tasks.id, w.taskId) });
        if (wt && !wt.completedAt) await notifyTask(tx, fx, wt, await assigneesOf(tx, wt.id), { pref: "taskAssigned", kind: "task.unblocked", title: "A task you're on is no longer blocked" });
      }
    }
  }
  changed(fx, current);
  await runAutomations(tx, fx, current, { type: "status_changed", to: target });
  return current;
}

/**
 * Assignee "Send back" (design TaskSendBack): ask the reviewer — or the creator when there's no reviewer — for more
 * time, more information, or to take the task back. Waits on the task until they accept or keep the original.
 */
export async function requestChange(tx: Tx, fx: TaskEffects, task: Task, actor: Actor, input: { type: ChangeRequestType; reason: string; proposedDueAt?: Date | null }) {
  if (!CHANGE_REQUEST_TYPES.includes(input.type)) throw new TaskError("Pick what you need");
  const reason = input.reason.trim().slice(0, 1000);
  if (!reason) throw new TaskError("Say why you're sending it back");
  if (task.completedAt) throw new TaskError("This task is already done");
  if (!(await assigneesOf(tx, task.id)).includes(actor.id)) throw new TaskError("Only someone assigned to the task can send it back", 403);
  const to = task.reviewerId ?? task.creatorId;
  if (!to || to === actor.id) throw new TaskError("There's no reviewer to send this back to — set one first");
  const proposed = input.type === "more_time" ? (input.proposedDueAt ?? null) : null;
  if (input.type === "more_time" && !proposed) throw new TaskError("Pick the new due date you need");
  const req: TaskChangeRequest = { type: input.type, reason, proposedDueAt: proposed?.toISOString() ?? null, byUserId: actor.id, toUserId: to, at: new Date().toISOString() };
  const [current] = (await tx.update(schema.tasks).set({ changeRequest: req }).where(eq(schema.tasks.id, task.id)).returning()) as [Task];
  await addActivity(tx, task, actor, "change_requested", { type: req.type, reason, proposedDueAt: req.proposedDueAt, to });
  const nm = await names(tx, [actor.id]);
  await notifyTask(tx, fx, current, [to], { pref: "taskReview", kind: "task.change_request", title: `${nm.get(actor.id) ?? actor.label} sent a task back to you`, body: reason.slice(0, 200), priority: "high" }, actor.id);
  changed(fx, current);
  return current;
}

/** The reviewer answers a send-back: accept (use the proposed date, if any) or keep the original. */
export async function resolveChange(tx: Tx, fx: TaskEffects, task: Task, actor: Actor, accept: boolean, opts: { isAdmin?: boolean } = {}) {
  const req = task.changeRequest;
  if (!req) throw new TaskError("Nothing is waiting on this task");
  if (req.toUserId !== actor.id && !opts.isAdmin) throw new TaskError("Only the reviewer can answer this", 403);
  await tx.update(schema.tasks).set({ changeRequest: null }).where(eq(schema.tasks.id, task.id));
  let current: Task = { ...task, changeRequest: null };
  if (accept && req.proposedDueAt) current = await updateTask(tx, fx, current, actor, { dueAt: new Date(req.proposedDueAt) });
  await addActivity(tx, task, actor, accept ? "change_accepted" : "change_declined", { type: req.type, proposedDueAt: req.proposedDueAt });
  const nm = await names(tx, [actor.id]);
  const who = nm.get(actor.id) ?? actor.label;
  await notifyTask(tx, fx, current, [req.byUserId], { pref: "taskReview", kind: accept ? "task.change_accepted" : "task.change_declined", title: accept ? (req.proposedDueAt ? `${who} accepted your new due date` : `${who} accepted your request`) : `${who} kept the original plan` }, actor.id);
  changed(fx, current);
  return current;
}

export async function deleteTask(tx: Tx, fx: TaskEffects, task: Task, actor: Actor, isAdmin: boolean) {
  if (task.creatorId !== actor.id && !isAdmin) throw new TaskError("Only the creator or an admin can delete a task", 403);
  await tx.update(schema.tasks).set({ deletedAt: new Date() }).where(eq(schema.tasks.id, task.id));
  await addActivity(tx, task, actor, "deleted", {});
  changed(fx, task);
}

// ---------- comments, checklist, dependencies, watchers ----------

export async function addComment(tx: Tx, fx: TaskEffects, task: Task, actor: Actor, body: string) {
  const clean = cleanText(body.replace(/\r\n/g, "\n").trim());
  if (!clean) throw new TaskError("Write a comment");
  if (clean.length > 8000) throw new TaskError("Comments can be up to 8000 characters");
  const mentions = [...new Set([...clean.matchAll(MENTION_RE)].map((m) => m[1]!))];
  const valid = await validMembers(tx, task.organizationId, mentions);
  const [c] = await tx.insert(schema.taskComments).values({ organizationId: task.organizationId, taskId: task.id, authorId: actor.id, body: clean, mentions: valid }).returning();
  if (valid.length) await tx.insert(schema.taskWatchers).values(valid.map((userId) => ({ organizationId: task.organizationId, taskId: task.id, userId }))).onConflictDoNothing();
  await tx.insert(schema.taskWatchers).values({ organizationId: task.organizationId, taskId: task.id, userId: actor.id }).onConflictDoNothing();
  const nm = await names(tx, [actor.id, ...valid]);
  const text = plainText(clean, nm).slice(0, 180);
  const who = nm.get(actor.id) ?? actor.label;
  await notifyTask(tx, fx, task, valid, { pref: "taskComments", kind: "task.mention", title: `${who} mentioned you on a task`, body: text, priority: "high" }, actor.id);
  const others = [...(await assigneesOf(tx, task.id)), ...(await watchersOf(tx, task.id)), ...(task.creatorId ? [task.creatorId] : [])].filter((u) => !valid.includes(u));
  await notifyTask(tx, fx, task, others, { pref: "taskComments", kind: "task.comment", title: `${who} commented on a task`, body: text }, actor.id);
  await addActivity(tx, task, actor, "comment", { commentId: c!.id });
  changed(fx, task);
  return c!;
}

export async function checklistOp(tx: Tx, fx: TaskEffects, task: Task, actor: Actor, op: { add?: string; toggle?: string; remove?: string; rename?: { id: string; text: string } }) {
  if (op.add?.trim()) {
    const [mx] = await tx.select({ p: sql<number>`coalesce(max(${schema.taskChecklist.position}), 0)`.mapWith(Number) }).from(schema.taskChecklist).where(eq(schema.taskChecklist.taskId, task.id));
    await tx.insert(schema.taskChecklist).values({ organizationId: task.organizationId, taskId: task.id, text: op.add.trim().slice(0, 500), position: (mx?.p ?? 0) + 1 });
  }
  if (op.toggle) {
    const item = await tx.query.taskChecklist.findFirst({ where: and(eq(schema.taskChecklist.id, op.toggle), eq(schema.taskChecklist.taskId, task.id)) });
    if (item) {
      await tx.update(schema.taskChecklist).set({ done: !item.done }).where(eq(schema.taskChecklist.id, item.id));
      await addActivity(tx, task, actor, "checklist", { text: item.text, done: !item.done });
    }
  }
  if (op.remove) await tx.delete(schema.taskChecklist).where(and(eq(schema.taskChecklist.id, op.remove), eq(schema.taskChecklist.taskId, task.id)));
  if (op.rename?.text.trim()) await tx.update(schema.taskChecklist).set({ text: op.rename.text.trim().slice(0, 500) }).where(and(eq(schema.taskChecklist.id, op.rename.id), eq(schema.taskChecklist.taskId, task.id)));
  changed(fx, task);
}

export async function setBlockedBy(tx: Tx, fx: TaskEffects, task: Task, actor: Actor, blockedById: string, on: boolean) {
  if (blockedById === task.id) throw new TaskError("A task can't block itself");
  const other = await tx.query.tasks.findFirst({ where: and(eq(schema.tasks.id, blockedById), eq(schema.tasks.organizationId, task.organizationId)) });
  if (!other) throw new TaskError("Task not found", 404);
  if (on) {
    const reverse = await tx.query.taskDependencies.findFirst({ where: and(eq(schema.taskDependencies.taskId, blockedById), eq(schema.taskDependencies.blockedById, task.id)) });
    if (reverse) throw new TaskError("These two tasks would block each other");
    await tx.insert(schema.taskDependencies).values({ organizationId: task.organizationId, taskId: task.id, blockedById }).onConflictDoNothing();
  } else await tx.delete(schema.taskDependencies).where(and(eq(schema.taskDependencies.taskId, task.id), eq(schema.taskDependencies.blockedById, blockedById)));
  await addActivity(tx, task, actor, on ? "blocked_by" : "unblocked_by", { taskId: blockedById, number: other.number });
  changed(fx, task);
}

export async function setWatching(tx: Tx, fx: TaskEffects, task: Task, userId: string, on: boolean) {
  if (on) await tx.insert(schema.taskWatchers).values({ organizationId: task.organizationId, taskId: task.id, userId }).onConflictDoNothing();
  else await tx.delete(schema.taskWatchers).where(and(eq(schema.taskWatchers.taskId, task.id), eq(schema.taskWatchers.userId, userId)));
  changed(fx, task);
}

// ---------- automations ----------

type AutomationEvent = { type: "created" } | { type: "assigned" } | { type: "overdue" } | { type: "status_changed"; to: TaskStatus };

/** Simple when/then rules (no chains: actions run by automations don't trigger more automations). */
export async function runAutomations(tx: Tx, fx: TaskEffects, task: Task, ev: AutomationEvent, depth = 0) {
  if (depth > 0) return;
  const rules = await tx
    .select()
    .from(schema.taskAutomations)
    .where(and(eq(schema.taskAutomations.organizationId, task.organizationId), eq(schema.taskAutomations.enabled, true), or(isNull(schema.taskAutomations.projectId), task.projectId ? eq(schema.taskAutomations.projectId, task.projectId) : sql`false`)));
  const robot: Actor = { id: "", label: "Automation" };
  for (const r of rules) {
    const w = r.rule.when;
    if (w.type !== ev.type) continue;
    if (w.type === "status_changed" && ev.type === "status_changed" && w.to !== ev.to) continue;
    const t = r.rule.then;
    if (t.type === "notify") {
      let to: string[] = t.userIds ?? [];
      if (t.to === "creator" && task.creatorId) to = [task.creatorId];
      if (t.to === "assignees") to = await assigneesOf(tx, task.id);
      if (t.to === "reviewer" && task.reviewerId) to = [task.reviewerId];
      if (t.to === "project_admins" && task.projectId)
        to = (await tx.select({ u: schema.projectMembers.userId }).from(schema.projectMembers).where(and(eq(schema.projectMembers.projectId, task.projectId), eq(schema.projectMembers.role, "admin")))).map((x) => x.u);
      if (t.to === "team_managers") {
        const a = await assigneesOf(tx, task.id);
        to = a.length
          ? (await tx.select({ u: schema.teamMembers.userId }).from(schema.teamMembers).where(and(eq(schema.teamMembers.role, "manager"), sql`${schema.teamMembers.teamId} in (select team_id from team_members where user_id in (${sql.join(a.map((x) => sql`${x}`), sql`, `)}))`))).map((x) => x.u)
          : [];
      }
      await notifyTask(tx, fx, task, to, { pref: "taskAssigned", kind: "task.automation", title: `${r.name}`, priority: ev.type === "overdue" ? "high" : "normal" });
    } else if (t.type === "assign") {
      const ok = await validMembers(tx, task.organizationId, [t.userId]);
      if (ok.length) {
        await tx.insert(schema.taskAssignees).values({ organizationId: task.organizationId, taskId: task.id, userId: t.userId }).onConflictDoNothing();
        await notifyTask(tx, fx, task, ok, { pref: "taskAssigned", kind: "task.assigned", title: `A task was assigned to you (${r.name})` });
      }
    } else if (t.type === "set_priority") {
      await tx.update(schema.tasks).set({ priority: t.priority }).where(eq(schema.tasks.id, task.id));
    } else if (t.type === "add_watcher") {
      await tx.insert(schema.taskWatchers).values({ organizationId: task.organizationId, taskId: task.id, userId: t.userId }).onConflictDoNothing();
    } else if (t.type === "post_to_channel") {
      // handled by the caller (needs a chat author); recorded for the drawer history
    }
    await tx.update(schema.taskAutomations).set({ runs: sql`${schema.taskAutomations.runs} + 1` }).where(eq(schema.taskAutomations.id, r.id));
    await addActivity(tx, task, robot, "automation", { name: r.name });
    changed(fx, task);
  }
}

// ---------- reading ----------

export interface TaskRow {
  id: string;
  key: string;
  number: number;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  projectId: string | null;
  projectName: string | null;
  projectColor: string | null;
  parentId: string | null;
  assigneeIds: string[];
  reviewerId: string | null;
  creatorId: string | null;
  dueAt: string | null;
  dueAllDay: boolean;
  dueTz: string | null;
  startAt: string | null;
  labels: string[];
  requiresReview: boolean;
  checklistDone: number;
  checklistTotal: number;
  subtasksDone: number;
  subtasksTotal: number;
  comments: number;
  attachments: number;
  blockedBy: number;
  position: number;
  completedAt: string | null;
  createdAt: string;
  leadId: string | null;
  recurring: boolean;
}

export interface TaskFilter {
  scope?: "my" | "assigned_by_me" | "project" | "conversation" | "all" | "review";
  projectId?: string;
  conversationId?: string;
  statuses?: TaskStatus[];
  assigneeId?: string;
  priority?: TaskPriority;
  label?: string;
  q?: string;
  includeDone?: boolean;
  doneSince?: Date;
  parentId?: string | null; // undefined = top-level only
  dueFrom?: Date;
  dueTo?: Date;
  ids?: string[];
  limit?: number;
}

export async function listTasks(tx: Tx, organizationId: string, v: Viewer, f: TaskFilter = {}): Promise<TaskRow[]> {
  const t = schema.tasks;
  const me = v.userId;
  const conds: (SQL | undefined)[] = [eq(t.organizationId, organizationId), isNull(t.deletedAt), visibleTasks(v)];
  if (f.ids) conds.push(f.ids.length ? inArray(t.id, f.ids) : sql`false`);
  else if (f.parentId === undefined) conds.push(isNull(t.parentId));
  else if (f.parentId) conds.push(eq(t.parentId, f.parentId));
  if (f.scope === "my") conds.push(sql`exists (select 1 from task_assignees a where a.task_id = ${t.id} and a.user_id = ${me})`);
  if (f.scope === "assigned_by_me") conds.push(and(eq(t.creatorId, me), sql`exists (select 1 from task_assignees a where a.task_id = ${t.id} and a.user_id <> ${me})`));
  // "Any admin" reviews (no named reviewer) show up for every owner/admin
  if (f.scope === "review") conds.push(and(eq(t.status, "in_review"), ["owner", "admin"].includes(v.role) ? or(eq(t.reviewerId, me), isNull(t.reviewerId)) : eq(t.reviewerId, me)));
  if (f.projectId) conds.push(eq(t.projectId, f.projectId));
  if (f.conversationId)
    conds.push(or(eq(t.sourceConversationId, f.conversationId), sql`exists (select 1 from projects p where p.id = ${t.projectId} and p.channel_id = ${f.conversationId})`));
  if (f.statuses?.length) conds.push(inArray(t.status, f.statuses));
  if (!f.includeDone) conds.push(f.doneSince ? or(isNull(t.completedAt), gte(t.completedAt, f.doneSince)) : isNull(t.completedAt));
  if (f.assigneeId) conds.push(sql`exists (select 1 from task_assignees a where a.task_id = ${t.id} and a.user_id = ${f.assigneeId})`);
  if (f.priority) conds.push(eq(t.priority, f.priority));
  if (f.label) conds.push(sql`${f.label} = any(${t.labels})`);
  if (f.dueFrom) conds.push(gte(t.dueAt, f.dueFrom));
  if (f.dueTo) conds.push(lt(t.dueAt, f.dueTo));
  if (f.q?.trim()) {
    const q = f.q.trim().slice(0, 100);
    const n = Number(q.replace(/^[A-Za-z]+-/, ""));
    conds.push(or(sql`search_tsv @@ websearch_to_tsquery('simple', ${q})`, ilike(t.title, `%${q.replace(/[%_]/g, "")}%`), Number.isInteger(n) && n > 0 ? eq(t.number, n) : undefined));
  }
  const prefix = await taskPrefix(tx, organizationId);
  const rows = await tx
    .select({
      task: t,
      projectName: schema.projects.name,
      projectColor: schema.projects.color,
      assigneeIds: sql<string[]>`coalesce((select array_agg(a.user_id) from task_assignees a where a.task_id = ${t.id}), '{}')`,
      checklistDone: sql<number>`(select count(*)::int from task_checklist c where c.task_id = ${t.id} and c.done)`,
      checklistTotal: sql<number>`(select count(*)::int from task_checklist c where c.task_id = ${t.id})`,
      subtasksDone: sql<number>`(select count(*)::int from tasks s where s.parent_id = ${t.id} and s.deleted_at is null and s.completed_at is not null)`,
      subtasksTotal: sql<number>`(select count(*)::int from tasks s where s.parent_id = ${t.id} and s.deleted_at is null)`,
      comments: sql<number>`(select count(*)::int from task_comments c where c.task_id = ${t.id} and c.deleted_at is null)`,
      attachments: sql<number>`(select count(*)::int from task_attachments f where f.task_id = ${t.id})`,
      blockedBy: sql<number>`(select count(*)::int from task_dependencies d join tasks b on b.id = d.blocked_by_id where d.task_id = ${t.id} and b.completed_at is null and b.deleted_at is null)`,
    })
    .from(t)
    .leftJoin(schema.projects, eq(schema.projects.id, t.projectId))
    .where(and(...conds))
    .orderBy(sql`${t.completedAt} is not null`, sql`${t.dueAt} asc nulls last`, desc(t.createdAt))
    .limit(Math.min(f.limit ?? 300, 1000));
  return rows.map((r) => toRow(r.task, prefix, r));
}

function toRow(task: Task, prefix: string, x: { projectName: string | null; projectColor: string | null; assigneeIds: string[]; checklistDone: number; checklistTotal: number; subtasksDone: number; subtasksTotal: number; comments: number; attachments?: number; blockedBy: number }): TaskRow {
  return {
    id: task.id,
    key: taskKey(prefix, task.number),
    number: task.number,
    title: task.title,
    status: task.status,
    priority: task.priority,
    projectId: task.projectId,
    projectName: x.projectName,
    projectColor: x.projectColor,
    parentId: task.parentId,
    assigneeIds: x.assigneeIds ?? [],
    reviewerId: task.reviewerId,
    creatorId: task.creatorId,
    dueAt: task.dueAt?.toISOString() ?? null,
    dueAllDay: task.dueAllDay,
    dueTz: task.dueTz,
    startAt: task.startAt?.toISOString() ?? null,
    labels: task.labels,
    requiresReview: task.requiresReview,
    checklistDone: Number(x.checklistDone),
    checklistTotal: Number(x.checklistTotal),
    subtasksDone: Number(x.subtasksDone),
    subtasksTotal: Number(x.subtasksTotal),
    comments: Number(x.comments),
    attachments: Number(x.attachments ?? 0),
    blockedBy: Number(x.blockedBy),
    position: task.position,
    completedAt: task.completedAt?.toISOString() ?? null,
    createdAt: task.createdAt.toISOString(),
    leadId: task.leadId,
    recurring: Boolean(task.recurrence),
  };
}

/** Find by id (uuid) or key ("JD-12"). Returns null if the viewer can't see it. */
export async function findTask(tx: Tx, organizationId: string, v: Viewer, idOrKey: string) {
  let where: SQL;
  if (/^[0-9a-f-]{36}$/i.test(idOrKey)) where = eq(schema.tasks.id, idOrKey);
  else {
    const n = Number(idOrKey.replace(/^[A-Za-z]+-/, ""));
    if (!Number.isInteger(n) || n < 1) return null;
    where = eq(schema.tasks.number, n);
  }
  const rows = await tx.select().from(schema.tasks).where(and(where, eq(schema.tasks.organizationId, organizationId), isNull(schema.tasks.deletedAt), visibleTasks(v))).limit(1);
  return rows[0] ?? null;
}

export async function taskDetail(tx: Tx, organizationId: string, v: Viewer, idOrKey: string) {
  const task = await findTask(tx, organizationId, v, idOrKey);
  if (!task) return null;
  const prefix = await taskPrefix(tx, organizationId);
  const [row] = await listTasks(tx, organizationId, v, { includeDone: true, ids: [task.id] });
  const [checklist, subtasks, comments, activity, blockers, blocking, attachments, watchers, project, parent, source] = await Promise.all([
    tx.select().from(schema.taskChecklist).where(eq(schema.taskChecklist.taskId, task.id)).orderBy(asc(schema.taskChecklist.position)),
    listTasks(tx, organizationId, v, { parentId: task.id, includeDone: true }),
    tx.select().from(schema.taskComments).where(and(eq(schema.taskComments.taskId, task.id), isNull(schema.taskComments.deletedAt))).orderBy(asc(schema.taskComments.createdAt)),
    tx.select().from(schema.taskActivity).where(eq(schema.taskActivity.taskId, task.id)).orderBy(asc(schema.taskActivity.createdAt)).limit(200),
    tx
      .select({ id: schema.tasks.id, number: schema.tasks.number, title: schema.tasks.title, status: schema.tasks.status, completedAt: schema.tasks.completedAt })
      .from(schema.taskDependencies)
      .innerJoin(schema.tasks, eq(schema.tasks.id, schema.taskDependencies.blockedById))
      .where(eq(schema.taskDependencies.taskId, task.id)),
    tx
      .select({ id: schema.tasks.id, number: schema.tasks.number, title: schema.tasks.title, status: schema.tasks.status, completedAt: schema.tasks.completedAt })
      .from(schema.taskDependencies)
      .innerJoin(schema.tasks, eq(schema.tasks.id, schema.taskDependencies.taskId))
      .where(eq(schema.taskDependencies.blockedById, task.id)),
    tx.select().from(schema.taskAttachments).where(eq(schema.taskAttachments.taskId, task.id)).orderBy(asc(schema.taskAttachments.createdAt)),
    watchersOf(tx, task.id),
    task.projectId ? tx.query.projects.findFirst({ where: eq(schema.projects.id, task.projectId) }) : null,
    task.parentId ? tx.query.tasks.findFirst({ where: eq(schema.tasks.id, task.parentId) }) : null,
    task.sourceMessageId ? tx.query.messages.findFirst({ where: eq(schema.messages.id, task.sourceMessageId) }) : null,
  ]);
  // Source card in the drawer: who wrote the message, where, and a short quote
  let sourceInfo: { authorId: string | null; authorName: string; conversationName: string; snippet: string } | null = null;
  if (source) {
    const conv = await tx.query.conversations.findFirst({ where: eq(schema.conversations.id, source.conversationId) });
    const mentionIds = [...source.body.matchAll(MENTION_RE)].map((m) => m[1]!);
    const nm = await names(tx, [...new Set([...(source.authorId ? [source.authorId] : []), ...mentionIds])]);
    const isChannel = conv?.kind === "channel" || conv?.kind === "private";
    sourceInfo = {
      authorId: source.authorId,
      authorName: source.authorId ? (nm.get(source.authorId) ?? "Former member") : "JD Connect",
      conversationName: isChannel ? `#${conv?.name ?? "channel"}` : conv?.kind === "group" ? (conv?.name ?? "a group") : "a direct message",
      snippet: plainText(source.body, nm).replace(/\s+/g, " ").slice(0, 240),
    };
  }
  return {
    task: row ?? toRow(task, prefix, { projectName: project?.name ?? null, projectColor: project?.color ?? null, assigneeIds: [], checklistDone: 0, checklistTotal: 0, subtasksDone: 0, subtasksTotal: 0, comments: 0, blockedBy: 0 }),
    description: task.description,
    recurrence: task.recurrence,
    customValues: task.customValues,
    fields: project?.fields ?? [],
    checklist: checklist.map((c) => ({ id: c.id, text: c.text, done: c.done })),
    subtasks,
    comments: comments.map((c) => ({ id: c.id, authorId: c.authorId, body: c.body, createdAt: c.createdAt.toISOString(), editedAt: c.editedAt?.toISOString() ?? null })),
    activity: activity.map((a) => ({ id: a.id, actorId: a.actorId, actorLabel: a.actorLabel, type: a.type, data: a.data, createdAt: a.createdAt.toISOString() })),
    blockers: blockers.map((b) => ({ id: b.id, key: taskKey(prefix, b.number), title: b.title, done: Boolean(b.completedAt) })),
    blocking: blocking.map((b) => ({ id: b.id, key: taskKey(prefix, b.number), title: b.title, done: Boolean(b.completedAt) })),
    attachments: attachments.map((a) => ({ id: a.id, name: a.name, mime: a.mime, size: a.size, uploaderId: a.uploaderId, createdAt: a.createdAt.toISOString() })),
    watcherIds: watchers,
    parent: parent ? { id: parent.id, key: taskKey(prefix, parent.number), title: parent.title } : null,
    source: source ? { conversationId: source.conversationId, messageId: source.id, ...sourceInfo! } : null,
    estimateMinutes: task.estimateMinutes,
    loggedMinutes: task.loggedMinutes,
    changeRequest: task.changeRequest ?? null,
    leadId: task.leadId,
  };
}
export type TaskDetail = NonNullable<Awaited<ReturnType<typeof taskDetail>>>;

