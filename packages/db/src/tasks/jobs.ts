/** Worker jobs for tasks: reminders in each person's own time zone, overdue automations, lead follow-up tasks. */
import { and, eq, gt, inArray, isNull, lte } from "drizzle-orm";
import * as schema from "../schema/index";
import type { Db } from "../index";
import type { Tx } from "../leads/core";
import { hidePhoneName } from "../leads/access";
import { zonedParts } from "../leads/shift";
import { createTask, newTaskEffects, notifyTask, runAutomations, taskKey, taskPrefix, updateTask, type Actor, type Task, type TaskEffects } from "./core";

async function tzOf(db: Db | Tx, userIds: string[]) {
  if (!userIds.length) return new Map<string, string>();
  const rows = await db.select().from(schema.userPrefs).where(inArray(schema.userPrefs.userId, userIds));
  return new Map(rows.map((r) => [r.userId, r.timezone]));
}

async function alreadyNotified(db: Db | Tx, userId: string, kind: string, url: string) {
  const rows = await db.select({ id: schema.notifications.id }).from(schema.notifications).where(and(eq(schema.notifications.userId, userId), eq(schema.notifications.kind, kind), eq(schema.notifications.url, url))).limit(1);
  return rows.length > 0;
}

/**
 * Due soon: 1 hour before. Overdue: once, at 10:00 in each assignee's time zone on the day after the due date.
 * Safe to run every minute (idempotent per person).
 */
export async function processTaskReminders(db: Db, now = new Date()): Promise<TaskEffects & { soon: number; overdue: number }> {
  const fx = newTaskEffects();
  let soon = 0;
  let overdue = 0;
  await db.transaction(async (tx) => {
    // --- due within the next hour
    const dueSoon = (await tx
      .select()
      .from(schema.tasks)
      .where(and(isNull(schema.tasks.completedAt), isNull(schema.tasks.deletedAt), isNull(schema.tasks.dueSoonNotifiedAt), eq(schema.tasks.dueAllDay, false), gt(schema.tasks.dueAt, now), lte(schema.tasks.dueAt, new Date(now.getTime() + 3600_000))))
      .limit(200)
      .for("update", { skipLocked: true })) as Task[];
    for (const t of dueSoon) {
      const a = (await tx.select({ u: schema.taskAssignees.userId }).from(schema.taskAssignees).where(eq(schema.taskAssignees.taskId, t.id))).map((r) => r.u);
      const mins = Math.max(1, Math.round((t.dueAt!.getTime() - now.getTime()) / 60000));
      await notifyTask(tx, fx, t, a, { pref: "taskDueSoon", kind: "task.due_soon", title: `Due in ${mins} min`, priority: "high" });
      await tx.update(schema.tasks).set({ dueSoonNotifiedAt: now }).where(eq(schema.tasks.id, t.id));
      soon++;
    }

    // --- overdue (checked per assignee in their time zone)
    const late = (await tx
      .select()
      .from(schema.tasks)
      .where(and(isNull(schema.tasks.completedAt), isNull(schema.tasks.deletedAt), isNull(schema.tasks.overdueNotifiedAt), lte(schema.tasks.dueAt, now)))
      .limit(300)
      .for("update", { skipLocked: true })) as Task[];
    for (const t of late) {
      const assignees = (await tx.select({ u: schema.taskAssignees.userId }).from(schema.taskAssignees).where(eq(schema.taskAssignees.taskId, t.id))).map((r) => r.u);
      const people = assignees.length ? assignees : t.creatorId ? [t.creatorId] : [];
      const tz = await tzOf(tx, people);
      const prefix = await taskPrefix(tx, t.organizationId);
      const url = `/tasks?t=${taskKey(prefix, t.number)}`;
      let pending = 0;
      for (const uid of people) {
        const zone = tz.get(uid) ?? t.dueTz ?? "Asia/Kolkata";
        const due = zonedParts(t.dueAt!, zone);
        const cur = zonedParts(now, zone);
        const dueDay = Date.UTC(due.year, due.month - 1, due.day);
        const curDay = Date.UTC(cur.year, cur.month - 1, cur.day);
        const ready = curDay > dueDay && (curDay - dueDay > 86400000 || cur.hour >= 10);
        if (!ready) {
          pending++;
          continue;
        }
        if (await alreadyNotified(tx, uid, "task.overdue", url)) continue;
        await notifyTask(tx, fx, t, [uid], { pref: "taskOverdue", kind: "task.overdue", title: "Task overdue", priority: "high" });
        overdue++;
      }
      if (!pending) {
        await tx.update(schema.tasks).set({ overdueNotifiedAt: now }).where(eq(schema.tasks.id, t.id));
        await runAutomations(tx, fx, t, { type: "overdue" });
      }
    }
  });
  return { ...fx, soon, overdue };
}

/**
 * Lead follow-ups as tasks (decision 5): keep one open task per lead that has a follow-up date, assigned to the
 * lead's assignee, in the "Lead follow-ups" project. Clearing the follow-up removes the open task.
 */
export async function syncLeadFollowUpTask(tx: Tx, fx: TaskEffects, leadId: string, actor: Actor) {
  const lead = await tx.query.leads.findFirst({ where: eq(schema.leads.id, leadId) });
  if (!lead) return;
  const existing = await tx.query.tasks.findFirst({ where: and(eq(schema.tasks.leadId, lead.id), isNull(schema.tasks.completedAt), isNull(schema.tasks.deletedAt)) });
  if (!lead.followUpAt || lead.deletedAt || lead.status === "won" || lead.status === "lost") {
    if (existing) await tx.update(schema.tasks).set({ deletedAt: new Date() }).where(eq(schema.tasks.id, existing.id));
    return;
  }
  const source = await tx.query.leadSources.findFirst({ where: eq(schema.leadSources.id, lead.sourceId) });
  // Tap to call: a customer nobody has reached yet keeps their number on the lead, behind the button
  const settings = await tx.query.leadSettings.findFirst({ where: eq(schema.leadSettings.organizationId, lead.organizationId), columns: { tapToCallSince: true } });
  const hide = Boolean(settings?.tapToCallSince) && !lead.firstReplyAt;
  const title = `Follow up: ${(hide ? hidePhoneName(lead.name) : lead.name) || "customer"} (${source?.short ?? "lead"})`;
  const assignees = lead.assignedTo ? [lead.assignedTo] : [];
  if (existing) {
    await updateTask(tx, fx, existing, actor, { title, dueAt: lead.followUpAt, assigneeIds: assignees });
    return;
  }
  let project = await tx.query.projects.findFirst({ where: and(eq(schema.projects.organizationId, lead.organizationId), eq(schema.projects.name, "Lead follow-ups")) });
  if (!project)
    [project] = await tx.insert(schema.projects).values({ organizationId: lead.organizationId, name: "Lead follow-ups", description: "Created automatically from lead follow-up dates. Private: each agent sees only their own follow-ups (like leads); owners, admins and managers see all.", color: "#0E64AD", visibility: "private" }).returning();
  await createTask(tx, fx, lead.organizationId, actor, {
    title,
    description: `${[lead.partType, lead.vehicle].filter(Boolean).join(" · ")}${lead.phone && !hide ? `\nPhone: ${lead.phone}` : ""}\nLead: /leads?id=${lead.id}`,
    projectId: project!.id,
    assigneeIds: assignees,
    dueAt: lead.followUpAt,
    priority: "high",
    labels: ["lead"],
    leadId: lead.id,
  });
}

