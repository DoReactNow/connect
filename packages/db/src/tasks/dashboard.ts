/**
 * Manager dashboard numbers (design board "Manager dashboard"): KPIs with a trend against the previous period,
 * workload and overdue by person, tasks waiting for review, project progress. Call inside withOrg.
 */
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import * as schema from "../schema/index";
import type { Tx } from "../leads/core";
import { seesAll, taskPrefix, visibleProjects, visibleTasks, type Viewer } from "./core";

export const DASHBOARD_PERIODS = { week: { label: "This week", days: 7 }, month: { label: "Last 30 days", days: 30 }, quarter: { label: "Quarter", days: 90 } } as const;
export type DashboardPeriod = keyof typeof DASHBOARD_PERIODS;

export interface DashboardPerson {
  userId: string;
  name: string;
  email: string;
  open: number;
  overdue: number;
  oldestOverdue: string | null; // ISO due date of the oldest overdue task
  urgentKey: string | null; // most urgent overdue task
  urgentTitle: string | null;
  donePeriod: number;
}

const ids = (xs: string[]) => sql.join((xs.length ? xs : ["-"]).map((x) => sql`${x}`), sql`, `);

export async function dashboardData(tx: Tx, organizationId: string, v: Viewer, opts: { period: DashboardPeriod; projectId?: string | null; now?: Date }) {
  const now = opts.now ?? new Date();
  const days = DASHBOARD_PERIODS[opts.period].days;
  const from = new Date(now.getTime() - days * 86400_000);
  const prevFrom = new Date(now.getTime() - 2 * days * 86400_000);
  const ts = (d: Date) => sql`${d.toISOString()}::timestamptz`;
  const prefix = await taskPrefix(tx, organizationId);
  const t = schema.tasks;
  const projectCond = opts.projectId ? eq(t.projectId, opts.projectId) : undefined;
  const base = and(eq(t.organizationId, organizationId), isNull(t.deletedAt), visibleTasks(v), projectCond);

  const [k] = await tx
    .select({
      open: sql<number>`count(*) filter (where ${t.completedAt} is null)`.mapWith(Number),
      // open at the start of the period (created before, not finished by then)
      openThen: sql<number>`count(*) filter (where ${t.createdAt} < ${ts(from)} and (${t.completedAt} is null or ${t.completedAt} >= ${ts(from)}))`.mapWith(Number),
      overdue: sql<number>`count(*) filter (where ${t.completedAt} is null and ${t.dueAt} < now())`.mapWith(Number),
      overdueThen: sql<number>`count(*) filter (where ${t.createdAt} < ${ts(from)} and ${t.dueAt} < ${ts(from)} and (${t.completedAt} is null or ${t.completedAt} >= ${ts(from)}))`.mapWith(Number),
      dueNext: sql<number>`count(*) filter (where ${t.completedAt} is null and ${t.dueAt} >= now() and ${t.dueAt} < now() + make_interval(days => ${days}))`.mapWith(Number),
      dueToday: sql<number>`count(*) filter (where ${t.completedAt} is null and ${t.dueAt} >= now() and ${t.dueAt} < now() + interval '1 day')`.mapWith(Number),
      done: sql<number>`count(*) filter (where ${t.completedAt} >= ${ts(from)})`.mapWith(Number),
      donePrev: sql<number>`count(*) filter (where ${t.completedAt} >= ${ts(prevFrom)} and ${t.completedAt} < ${ts(from)})`.mapWith(Number),
      avgDays: sql<number | null>`avg(extract(epoch from (${t.completedAt} - ${t.createdAt})) / 86400) filter (where ${t.completedAt} >= ${ts(from)})`.mapWith((x) => (x == null ? null : Number(x))),
      avgDaysPrev: sql<number | null>`avg(extract(epoch from (${t.completedAt} - ${t.createdAt})) / 86400) filter (where ${t.completedAt} >= ${ts(prevFrom)} and ${t.completedAt} < ${ts(from)})`.mapWith((x) => (x == null ? null : Number(x))),
    })
    .from(t)
    .where(base);

  // People in scope: everyone, or the manager's team members
  let peopleIds: string[] | null = null;
  // A member given "See the manager dashboards" (Settings → Roles, 2026-12-09): the people in their own teams
  const scopeTeams = v.role === "manager" ? v.managedTeamIds : v.teamIds;
  if (!seesAll(v)) peopleIds = (await tx.select({ u: schema.teamMembers.userId }).from(schema.teamMembers).where(inArray(schema.teamMembers.teamId, scopeTeams.length ? scopeTeams : ["00000000-0000-0000-0000-000000000000"]))).map((r) => r.u);
  const load = await tx.execute<{ user_id: string; name: string; email: string; open: number; overdue: number; oldest: string | null; urgent_number: number | null; urgent_title: string | null; done_period: number }>(sql`
    select a.user_id, coalesce(nullif(u.name,''), u.email) as name, u.email,
      count(*) filter (where t.completed_at is null)::int as open,
      count(*) filter (where t.completed_at is null and t.due_at < now())::int as overdue,
      min(t.due_at) filter (where t.completed_at is null and t.due_at < now()) as oldest,
      count(*) filter (where t.completed_at >= ${ts(from)})::int as done_period,
      (select x.number from tasks x join task_assignees xa on xa.task_id = x.id where xa.user_id = a.user_id and x.organization_id = ${organizationId}
         and x.deleted_at is null and x.completed_at is null and x.due_at < now() ${opts.projectId ? sql`and x.project_id = ${opts.projectId}` : sql``}
         order by array_position(array['urgent','high','medium','low','none'], x.priority), x.due_at limit 1) as urgent_number,
      (select x.title from tasks x join task_assignees xa on xa.task_id = x.id where xa.user_id = a.user_id and x.organization_id = ${organizationId}
         and x.deleted_at is null and x.completed_at is null and x.due_at < now() ${opts.projectId ? sql`and x.project_id = ${opts.projectId}` : sql``}
         order by array_position(array['urgent','high','medium','low','none'], x.priority), x.due_at limit 1) as urgent_title
    from task_assignees a join tasks t on t.id = a.task_id join users u on u.id = a.user_id
    where t.organization_id = ${organizationId} and t.deleted_at is null
      ${opts.projectId ? sql`and t.project_id = ${opts.projectId}` : sql``}
      ${peopleIds ? sql`and a.user_id in (${ids(peopleIds)})` : sql``}
    group by a.user_id, u.name, u.email order by open desc`);
  const people: DashboardPerson[] = [...load].map((r) => ({
    userId: r.user_id,
    name: r.name,
    email: r.email,
    open: Number(r.open),
    overdue: Number(r.overdue),
    oldestOverdue: r.oldest ? new Date(r.oldest).toISOString() : null,
    urgentKey: r.urgent_number ? `${prefix}-${r.urgent_number}` : null,
    urgentTitle: r.urgent_title,
    donePeriod: Number(r.done_period),
  }));

  const review = await tx
    .select({ id: t.id, number: t.number, title: t.title, updatedAt: t.updatedAt, reviewerId: t.reviewerId, assigneeId: sql<string | null>`(select a.user_id from task_assignees a where a.task_id = ${t.id} limit 1)` })
    .from(t)
    .where(and(base, eq(t.status, "in_review")))
    .orderBy(t.updatedAt)
    .limit(20);

  const progress = await tx.execute<{ id: string; name: string; color: string; total: number; done: number }>(sql`
    select p.id, p.name, p.color, count(t.id)::int as total, count(t.id) filter (where t.completed_at is not null)::int as done
    from projects p left join tasks t on t.project_id = p.id and t.deleted_at is null
    where p.organization_id = ${organizationId} and p.archived_at is null ${opts.projectId ? sql`and p.id = ${opts.projectId}` : sql``}
    group by p.id order by p.name`);
  const projects = await tx.select({ id: schema.projects.id, name: schema.projects.name, color: schema.projects.color }).from(schema.projects).where(and(eq(schema.projects.organizationId, organizationId), isNull(schema.projects.archivedAt), visibleProjects(v)));
  const allowed = new Set(projects.map((p) => p.id));
  return {
    prefix,
    from,
    kpi: k!,
    people,
    review: review.map((r) => ({ ...r, key: `${prefix}-${r.number}` })),
    progress: [...progress].filter((p) => allowed.has(p.id)),
    projects: projects.sort((a, b) => a.name.localeCompare(b.name)),
  };
}
export type DashboardData = Awaited<ReturnType<typeof dashboardData>>;

/** CSV of the per-person numbers (Export on the dashboard). */
export function dashboardCsv(d: DashboardData, periodLabel: string) {
  const q = (s: string | number | null) => {
    const v = s == null ? "" : String(s);
    return /[",\n]/.test(v) || /^[=+\-@]/.test(v) ? `"${v.replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"` : v;
  };
  const rows = [["Person", "Email", "Open", "Overdue", "Oldest overdue (days)", "Most urgent", `Done (${periodLabel})`]];
  for (const p of d.people) {
    const oldest = p.oldestOverdue ? Math.max(0, Math.floor((Date.now() - Date.parse(p.oldestOverdue)) / 86400_000)) : "";
    rows.push([p.name, p.email, String(p.open), String(p.overdue), String(oldest), p.urgentKey ? `${p.urgentKey} ${p.urgentTitle ?? ""}` : "", String(p.donePeriod)]);
  }
  return rows.map((r) => r.map(q).join(",")).join("\r\n") + "\r\n";
}
