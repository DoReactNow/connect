"use server";

import { and, asc, eq, inArray } from "drizzle-orm";
import { audit, getDb, schema } from "@connect/db";
import { newChatEffects, postCard } from "@connect/db/chat";
import {
  addComment,
  checklistOp,
  createTask,
  deleteTask,
  getTaskForUpdate,
  parseQuickAdd,
  requestChange,
  resolveChange,
  setBlockedBy,
  setStatus,
  setWatching,
  taskKey,
  taskPrefix,
  TaskError,
  updateTask,
  canSeeTask,
  seesAll,
  visibleProjects,
} from "@connect/db/tasks";
import type { AutomationRule, ChangeRequestType, Recurrence, TaskPriority, TaskStatus, TemplateData } from "@connect/db/schema";
import { runChatEffects } from "@/lib/effects";
import { canChangeProject, NO_PERMISSION } from "@/lib/permission-gates";
import { localToUtc, taskAction, teamsAndPeople, type TaskCtx } from "@/lib/tasks";

const actor = (ctx: TaskCtx) => ({ id: ctx.user.id, label: ctx.user.name || ctx.user.email });

async function loadVisible(tx: Parameters<Parameters<typeof taskAction>[0]>[0]["tx"], ctx: TaskCtx, id: string) {
  const t = await getTaskForUpdate(tx, id);
  if (!t || !(await canSeeTask(tx, ctx.viewer, t.id))) throw new TaskError("Task not found", 404);
  return t;
}

/** Post a live task card into a conversation (chat ⇄ tasks). */
async function postTaskCard(ctx: TaskCtx, conversationId: string, taskId: string, number: number) {
  const fx = newChatEffects();
  const { withOrg } = await import("@connect/db");
  const prefix = await withOrg(ctx.org.id, (tx) => taskPrefix(tx, ctx.org.id));
  const m = await withOrg(ctx.org.id, async (tx) => {
    const msg = await postCard(tx, fx, conversationId, ctx.user.id, { type: "task", taskId, key: taskKey(prefix, number) });
    await tx.update(schema.tasks).set({ cardMessageId: msg.id }).where(eq(schema.tasks.id, taskId));
    return msg;
  });
  await runChatEffects(fx);
  return m;
}

/** One-line quick add (also used by "/task …" in chat). */
export async function quickAddAction(text: string, opts: { projectId?: string | null; conversationId?: string | null; parentId?: string | null; assignToMe?: boolean; status?: TaskStatus } = {}) {
  const r = await taskAction(async ({ tx, fx, ctx }) => {
    const { people, projects } = await teamsAndPeople(tx, ctx.org.id);
    const visible = await tx.select({ id: schema.projects.id, name: schema.projects.name }).from(schema.projects).where(and(eq(schema.projects.organizationId, ctx.org.id), visibleProjects(ctx.viewer)));
    const p = parseQuickAdd(text, { people: people.map((x) => ({ id: x.id, name: x.name })), projects: visible, timezone: ctx.tz });
    void projects;
    if (!p.title) throw new TaskError("Give the task a title");
    const t = await createTask(tx, fx, ctx.org.id, actor(ctx), {
      title: p.title,
      projectId: p.projectId ?? opts.projectId ?? null,
      parentId: opts.parentId ?? null,
      assigneeIds: p.assigneeIds.length ? p.assigneeIds : opts.assignToMe !== false ? [ctx.user.id] : [],
      priority: p.priority ?? "none",
      dueAt: p.due?.at ?? null,
      dueAllDay: p.due?.allDay ?? false,
      dueTz: ctx.tz,
      labels: p.labels,
      sourceConversationId: opts.conversationId ?? null,
    });
    // Board "Add task" in a column other than To do: move it there (same rules as dragging, e.g. review)
    if (opts.status && opts.status !== "todo") await setStatus(tx, fx, t, opts.status, actor(ctx), { isAdmin: ctx.isAdmin, timezone: ctx.tz });
    return { id: t.id, number: t.number, key: taskKey(await taskPrefix(tx, ctx.org.id), t.number) };
  });
  if (r.ok && opts.conversationId) {
    const ctx = await import("@/lib/tasks").then((m) => m.requireTasks());
    await postTaskCard(ctx, opts.conversationId, r.data.id, r.data.number).catch(() => {});
  }
  return r;
}

export interface TaskForm {
  title: string;
  description?: string | null;
  projectId?: string | null;
  assigneeIds?: string[];
  reviewerId?: string | null;
  requiresReview?: boolean;
  priority?: TaskPriority;
  due?: string | null; // "YYYY-MM-DD" or "YYYY-MM-DDTHH:mm" in dueTz
  dueTz?: string | null;
  labels?: string[];
  recurrence?: Recurrence | null;
  checklist?: string[];
  fromMessageId?: string | null;
  postCard?: boolean;
  parentId?: string | null;
}

export async function createTaskAction(form: TaskForm) {
  let conversationId: string | null = null;
  const r = await taskAction(async ({ tx, fx, ctx }) => {
    const tz = form.dueTz || ctx.tz;
    const due = form.due ? localToUtc(form.due, tz) : null;
    if (form.fromMessageId) {
      const m = await tx.query.messages.findFirst({ where: eq(schema.messages.id, form.fromMessageId) });
      if (!m) throw new TaskError("Message not found", 404);
      const mem = await tx.query.conversationMembers.findFirst({ where: and(eq(schema.conversationMembers.conversationId, m.conversationId), eq(schema.conversationMembers.userId, ctx.user.id)) });
      if (!mem) throw new TaskError("Message not found", 404);
      conversationId = m.conversationId;
    }
    const t = await createTask(tx, fx, ctx.org.id, actor(ctx), {
      title: form.title,
      description: form.description,
      // A subtask added without a project goes in its parent's project (e.g. "Add subtask" on the phone)
      projectId: form.projectId || (form.parentId ? ((await tx.query.tasks.findFirst({ where: eq(schema.tasks.id, form.parentId), columns: { projectId: true } }))?.projectId ?? null) : null),
      parentId: form.parentId || null,
      assigneeIds: form.assigneeIds ?? [],
      reviewerId: form.reviewerId || null,
      requiresReview: form.requiresReview,
      priority: form.priority ?? "none",
      dueAt: due,
      dueAllDay: Boolean(form.due && form.due.length === 10),
      dueTz: tz,
      labels: form.labels,
      recurrence: form.recurrence ?? null,
      checklist: form.checklist,
      sourceMessageId: form.fromMessageId ?? null,
      sourceConversationId: conversationId,
    });
    return { id: t.id, number: t.number, key: taskKey(await taskPrefix(tx, ctx.org.id), t.number) };
  });
  if (r.ok && conversationId && form.postCard !== false) {
    const ctx = await import("@/lib/tasks").then((m) => m.requireTasks());
    await postTaskCard(ctx, conversationId, r.data.id, r.data.number).catch(() => {});
  }
  return r;
}

export interface TaskPatch {
  title?: string;
  description?: string | null;
  projectId?: string | null;
  assigneeIds?: string[];
  reviewerId?: string | null;
  requiresReview?: boolean;
  priority?: TaskPriority;
  due?: string | null;
  dueTz?: string | null;
  startDate?: string | null;
  labels?: string[];
  recurrence?: Recurrence | null;
  customValues?: Record<string, unknown>;
  estimateMinutes?: number | null;
  loggedMinutes?: number;
}

type TaskTx = Parameters<Parameters<typeof taskAction>[0]>[0]["tx"];
type LoadedTask = Awaited<ReturnType<typeof loadVisible>>;

/**
 * Who may change what on a task (QA P1-7). Seeing a task (watcher, project member, team manager) isn't enough.
 * - settings (review on/off, reviewer, due date, assignees, project, repeat): the creator, the reviewer, a project
 *   admin / the project's creator, an org owner/admin, or a manager of one of the assignees' teams.
 * - content (title, description, checklist, priority, labels, fields, time): the above plus the assignees.
 * Status keeps its own rules in setStatus (assignees can move it, but "done" goes to review when review is on).
 */
async function taskEditRights(tx: TaskTx, ctx: TaskCtx, t: LoadedTask) {
  const me = ctx.user.id;
  const assignees = (await tx.select({ userId: schema.taskAssignees.userId }).from(schema.taskAssignees).where(eq(schema.taskAssignees.taskId, t.id))).map((r) => r.userId);
  let projectAdmin = false;
  if (t.projectId) {
    const p = await tx.query.projects.findFirst({ where: eq(schema.projects.id, t.projectId), columns: { createdBy: true } });
    const pm = await tx.query.projectMembers.findFirst({ where: and(eq(schema.projectMembers.projectId, t.projectId), eq(schema.projectMembers.userId, me)), columns: { role: true } });
    projectAdmin = p?.createdBy === me || pm?.role === "admin";
  }
  let teamManager = ctx.viewer.role === "manager" && seesAll(ctx.viewer); // a manager in an org without teams sees and runs everything
  if (!teamManager && ctx.viewer.managedTeamIds.length && assignees.length) {
    const hit = await tx
      .select({ userId: schema.teamMembers.userId })
      .from(schema.teamMembers)
      .where(and(inArray(schema.teamMembers.teamId, ctx.viewer.managedTeamIds), inArray(schema.teamMembers.userId, assignees)))
      .limit(1);
    teamManager = hit.length > 0;
  }
  const settings = ctx.isAdmin || projectAdmin || teamManager || t.creatorId === me || t.reviewerId === me;
  return { settings, content: settings || assignees.includes(me), assignees };
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

export async function updateTaskAction(id: string, patch: TaskPatch) {
  return taskAction(async ({ tx, fx, ctx }) => {
    const t = await loadVisible(tx, ctx, id);
    const tz = patch.dueTz || t.dueTz || ctx.tz;
    const rights = await taskEditRights(tx, ctx, t);
    const dueAt = patch.due === undefined ? undefined : patch.due ? localToUtc(patch.due, tz) : null;
    // Only fields that really change count (the drawer may send the whole form back)
    const settingsChange =
      (patch.projectId !== undefined && (patch.projectId || null) !== t.projectId) ||
      (patch.reviewerId !== undefined && (patch.reviewerId || null) !== t.reviewerId) ||
      (patch.requiresReview !== undefined && patch.requiresReview !== t.requiresReview) ||
      (dueAt !== undefined && (dueAt?.getTime() ?? null) !== (t.dueAt?.getTime() ?? null)) ||
      (patch.assigneeIds !== undefined && !sameSet([...new Set(patch.assigneeIds)], rights.assignees)) ||
      (patch.recurrence !== undefined && JSON.stringify(patch.recurrence ?? null) !== JSON.stringify(t.recurrence ?? null));
    if (settingsChange && !rights.settings) throw new TaskError("Only the task’s creator, reviewer or an admin can change its review, due date, people or project", 403);
    if (!rights.content) throw new TaskError("Only the people on this task (or an admin) can edit it", 403);
    // Moving into a project: only one this person can see
    if (patch.projectId && patch.projectId !== t.projectId) {
      const p = await tx.select({ id: schema.projects.id }).from(schema.projects).where(and(eq(schema.projects.id, patch.projectId), eq(schema.projects.organizationId, ctx.org.id), visibleProjects(ctx.viewer))).limit(1);
      if (!p.length) throw new TaskError("Project not found", 404);
    }
    await updateTask(tx, fx, t, actor(ctx), {
      title: patch.title,
      description: patch.description,
      projectId: patch.projectId,
      assigneeIds: patch.assigneeIds,
      reviewerId: patch.reviewerId,
      requiresReview: patch.requiresReview,
      priority: patch.priority,
      dueAt,
      dueAllDay: patch.due === undefined ? undefined : Boolean(patch.due && patch.due.length === 10),
      dueTz: patch.due !== undefined || patch.dueTz !== undefined ? tz : undefined,
      startAt: patch.startDate === undefined ? undefined : patch.startDate ? localToUtc(patch.startDate, tz) : null,
      labels: patch.labels,
      recurrence: patch.recurrence,
      customValues: patch.customValues,
      estimateMinutes: patch.estimateMinutes,
      loggedMinutes: patch.loggedMinutes,
    });
  });
}

/** Assignee "Send back" to the reviewer: reason, what they need, and (for more time) the new due date. */
export async function requestChangeAction(id: string, input: { type: ChangeRequestType; reason: string; proposedDue?: string | null }) {
  return taskAction(async ({ tx, fx, ctx }) => {
    const t = await loadVisible(tx, ctx, id);
    const tz = t.dueTz || ctx.tz;
    await requestChange(tx, fx, t, actor(ctx), { type: input.type, reason: input.reason, proposedDueAt: input.proposedDue ? localToUtc(input.proposedDue, tz) : null });
  });
}

/** The reviewer accepts the send-back (and its new date) or keeps the original. */
export async function resolveChangeAction(id: string, accept: boolean) {
  return taskAction(async ({ tx, fx, ctx }) => {
    await resolveChange(tx, fx, await loadVisible(tx, ctx, id), actor(ctx), accept, { isAdmin: ctx.isAdmin });
  });
}

export async function setStatusAction(id: string, status: TaskStatus, reason?: string) {
  return taskAction(async ({ tx, fx, ctx }) => {
    const t = await loadVisible(tx, ctx, id);
    const r = await setStatus(tx, fx, t, status, actor(ctx), { reason, isAdmin: ctx.isAdmin, timezone: ctx.tz });
    return { status: r.status };
  });
}

/** Board drag: new status + position between neighbours. */
export async function moveTaskAction(id: string, status: TaskStatus, position: number) {
  return taskAction(async ({ tx, fx, ctx }) => {
    const t = await loadVisible(tx, ctx, id);
    await tx.update(schema.tasks).set({ position }).where(eq(schema.tasks.id, t.id));
    const r = t.status !== status ? await setStatus(tx, fx, { ...t, position }, status, actor(ctx), { isAdmin: ctx.isAdmin, timezone: ctx.tz }) : t;
    return { status: r.status };
  });
}

export async function deleteTaskAction(id: string) {
  return taskAction(async ({ tx, fx, ctx }) => deleteTask(tx, fx, await loadVisible(tx, ctx, id), actor(ctx), ctx.isAdmin));
}
export async function commentAction(id: string, body: string) {
  return taskAction(async ({ tx, fx, ctx }) => {
    await addComment(tx, fx, await loadVisible(tx, ctx, id), actor(ctx), body);
  });
}
export async function checklistAction(id: string, op: { add?: string; toggle?: string; remove?: string }) {
  return taskAction(async ({ tx, fx, ctx }) => {
    const t = await loadVisible(tx, ctx, id);
    if (!(await taskEditRights(tx, ctx, t)).content) throw new TaskError("Only the people on this task (or an admin) can edit it", 403);
    return checklistOp(tx, fx, t, actor(ctx), op);
  });
}
export async function blockedByAction(id: string, otherKey: string, on: boolean) {
  return taskAction(async ({ tx, fx, ctx }) => {
    const t = await loadVisible(tx, ctx, id);
    const n = Number(otherKey.replace(/^[A-Za-z]+-/, ""));
    const other = Number.isInteger(n) ? await tx.query.tasks.findFirst({ where: and(eq(schema.tasks.organizationId, ctx.org.id), eq(schema.tasks.number, n)) }) : null;
    if (!other || !(await canSeeTask(tx, ctx.viewer, other.id))) throw new TaskError(`Task ${otherKey} not found`, 404);
    await setBlockedBy(tx, fx, t, actor(ctx), other.id, on);
  });
}
export async function watchAction(id: string, on: boolean) {
  return taskAction(async ({ tx, fx, ctx }) => setWatching(tx, fx, await loadVisible(tx, ctx, id), ctx.user.id, on));
}

// ---------- projects ----------

export async function saveProjectAction(input: { id?: string; name: string; description?: string; color?: string; visibility: "org" | "team" | "private"; teamId?: string | null; channelId?: string | null; memberIds?: string[]; fields?: { id: string; name: string; type: "text" | "number" | "select" | "date"; options?: string[] }[] }) {
  return taskAction(async ({ tx, ctx }) => {
    // New projects: "Create and manage projects" (Settings → Roles). Guests never get past taskAction ("Use tasks").
    if (!input.id && !ctx.perms.has("manage_projects")) throw new TaskError(NO_PERMISSION.manage_projects, 403);
    const name = input.name.trim().slice(0, 80);
    if (!name) throw new TaskError("Give the project a name");
    if (input.visibility === "team" && !input.teamId) throw new TaskError("Pick the team that owns this project");
    const values = {
      name,
      description: input.description?.trim().slice(0, 1000) || null,
      color: /^#[0-9a-f]{6}$/i.test(input.color ?? "") ? input.color! : "#5B4FE9",
      visibility: input.visibility,
      teamId: input.visibility === "team" ? input.teamId ?? null : null,
      // Only when sent: the website's project settings form doesn't send it, and saving used to unlink the channel
      ...("channelId" in input ? { channelId: input.channelId || null } : {}),
      ...(input.fields ? { fields: input.fields.slice(0, 20).map((f) => ({ id: f.id || crypto.randomUUID(), name: f.name.slice(0, 40), type: f.type, options: f.options?.slice(0, 30) })) } : {}),
    };
    let id = input.id;
    if (id) {
      const p = await tx.query.projects.findFirst({ where: eq(schema.projects.id, id) });
      if (!p) throw new TaskError("Project not found", 404);
      const me = await tx.query.projectMembers.findFirst({ where: and(eq(schema.projectMembers.projectId, id), eq(schema.projectMembers.userId, ctx.user.id)) });
      if (!canChangeProject({ isOrgAdmin: ctx.isAdmin, isProjectAdmin: me?.role === "admin", isCreator: p.createdBy === ctx.user.id })) throw new TaskError("Only project admins can change the project", 403);
      await tx.update(schema.projects).set(values).where(eq(schema.projects.id, id));
    } else {
      const clash = await tx.query.projects.findFirst({ where: and(eq(schema.projects.organizationId, ctx.org.id), eq(schema.projects.name, name)) });
      if (clash) throw new TaskError("A project with this name already exists");
      const [p] = await tx.insert(schema.projects).values({ ...values, organizationId: ctx.org.id, createdBy: ctx.user.id }).returning();
      id = p!.id;
      await tx.insert(schema.projectMembers).values({ organizationId: ctx.org.id, projectId: id, userId: ctx.user.id, role: "admin" });
    }
    if (input.memberIds) {
      const valid = (await teamsAndPeople(tx, ctx.org.id)).people.map((p) => p.id);
      const want = [...new Set(input.memberIds.filter((u) => valid.includes(u)))];
      const cur = await tx.select().from(schema.projectMembers).where(eq(schema.projectMembers.projectId, id));
      for (const m of cur) if (!want.includes(m.userId) && m.role !== "admin") await tx.delete(schema.projectMembers).where(and(eq(schema.projectMembers.projectId, id), eq(schema.projectMembers.userId, m.userId)));
      const add = want.filter((u) => !cur.some((c) => c.userId === u));
      if (add.length) await tx.insert(schema.projectMembers).values(add.map((userId) => ({ organizationId: ctx.org.id, projectId: id!, userId }))).onConflictDoNothing();
    }
    return { id };
  });
}

export async function archiveProjectAction(id: string, archived: boolean) {
  return taskAction(async ({ tx, ctx }) => {
    const p = await tx.query.projects.findFirst({ where: eq(schema.projects.id, id) });
    if (!p) throw new TaskError("Project not found", 404);
    const me = await tx.query.projectMembers.findFirst({ where: and(eq(schema.projectMembers.projectId, id), eq(schema.projectMembers.userId, ctx.user.id)) });
    if (!canChangeProject({ isOrgAdmin: ctx.isAdmin, isProjectAdmin: me?.role === "admin", isCreator: p.createdBy === ctx.user.id })) throw new TaskError("Only project admins can archive", 403);
    await tx.update(schema.projects).set({ archivedAt: archived ? new Date() : null }).where(eq(schema.projects.id, id));
  });
}

// ---------- automations + templates ----------

export async function saveAutomationAction(input: { id?: string; name: string; projectId?: string | null; rule: AutomationRule; enabled?: boolean }) {
  const r = await taskAction(async ({ tx, ctx }) => {
    if (!ctx.perms.has("manage_automations")) throw new TaskError(NO_PERMISSION.manage_automations, 403); // Settings → Roles
    const name = input.name.trim().slice(0, 80) || "Automation";
    if (input.id) {
      await tx.update(schema.taskAutomations).set({ name, rule: input.rule, projectId: input.projectId || null, enabled: input.enabled ?? true }).where(eq(schema.taskAutomations.id, input.id));
      return { id: input.id };
    }
    const [a] = await tx.insert(schema.taskAutomations).values({ organizationId: ctx.org.id, name, rule: input.rule, projectId: input.projectId || null, createdBy: ctx.user.id }).returning();
    return { id: a!.id, orgId: ctx.org.id, userId: ctx.user.id };
  });
  if (r.ok && "orgId" in r.data) await audit(getDb(), { organizationId: r.data.orgId as string, actorUserId: r.data.userId as string, action: "tasks.automation_created", targetId: r.data.id });
  return r;
}
export async function deleteAutomationAction(id: string) {
  return taskAction(async ({ tx, ctx }) => {
    if (!ctx.perms.has("manage_automations")) throw new TaskError(NO_PERMISSION.manage_automations, 403);
    await tx.delete(schema.taskAutomations).where(eq(schema.taskAutomations.id, id));
  });
}
export async function saveTemplateAction(input: { name: string; projectId?: string | null; data: TemplateData }) {
  return taskAction(async ({ tx, ctx }) => {
    const [t] = await tx.insert(schema.taskTemplates).values({ organizationId: ctx.org.id, name: input.name.trim().slice(0, 80) || input.data.title, projectId: input.projectId || null, data: input.data, createdBy: ctx.user.id }).returning();
    return { id: t!.id };
  });
}
export async function deleteTemplateAction(id: string) {
  return taskAction(async ({ tx }) => {
    await tx.delete(schema.taskTemplates).where(eq(schema.taskTemplates.id, id));
  });
}
export async function listTemplatesAction() {
  return taskAction(async ({ tx, ctx }) => tx.select().from(schema.taskTemplates).where(eq(schema.taskTemplates.organizationId, ctx.org.id)).orderBy(asc(schema.taskTemplates.name)));
}
