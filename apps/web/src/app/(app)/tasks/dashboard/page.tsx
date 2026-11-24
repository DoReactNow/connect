import Link from "next/link";
import { redirect } from "next/navigation";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { schema, withOrg } from "@connect/db";
import { seesAll, taskPrefix, visibleProjects, visibleTasks } from "@connect/db/tasks";
import { card } from "@/components/ui";
import { requireTasks } from "@/lib/tasks";

export const dynamic = "force-dynamic";

export default async function TaskDashboard() {
  const ctx = await requireTasks();
  if (!["owner", "admin", "manager"].includes(ctx.role)) redirect("/tasks");
  const v = ctx.viewer;
  const data = await withOrg(ctx.org.id, async (tx) => {
    const prefix = await taskPrefix(tx, ctx.org.id);
    const base = and(eq(schema.tasks.organizationId, ctx.org.id), isNull(schema.tasks.deletedAt), visibleTasks(v));
    const t = schema.tasks;
    const [k] = await tx
      .select({
        open: sql<number>`count(*) filter (where ${t.completedAt} is null)`.mapWith(Number),
        overdue: sql<number>`count(*) filter (where ${t.completedAt} is null and ${t.dueAt} < now())`.mapWith(Number),
        dueWeek: sql<number>`count(*) filter (where ${t.completedAt} is null and ${t.dueAt} >= now() and ${t.dueAt} < now() + interval '7 days')`.mapWith(Number),
        doneWeek: sql<number>`count(*) filter (where ${t.completedAt} >= now() - interval '7 days')`.mapWith(Number),
        avgDays: sql<number | null>`avg(extract(epoch from (${t.completedAt} - ${t.createdAt})) / 86400) filter (where ${t.completedAt} >= now() - interval '30 days')`.mapWith((x) => (x == null ? null : Number(x))),
      })
      .from(t)
      .where(base);
    // People in scope: everyone, or the manager's team members
    let peopleIds: string[] | null = null;
    if (!seesAll(v)) peopleIds = (await tx.select({ u: schema.teamMembers.userId }).from(schema.teamMembers).where(inArray(schema.teamMembers.teamId, v.managedTeamIds.length ? v.managedTeamIds : ["00000000-0000-0000-0000-000000000000"]))).map((r) => r.u);
    const load = await tx.execute<{ user_id: string; name: string; open: number; overdue: number; oldest: string | null }>(sql`
      select a.user_id, coalesce(nullif(u.name,''), u.email) as name,
        count(*) filter (where t.completed_at is null)::int as open,
        count(*) filter (where t.completed_at is null and t.due_at < now())::int as overdue,
        min(t.due_at) filter (where t.completed_at is null and t.due_at < now()) as oldest
      from task_assignees a join tasks t on t.id = a.task_id join users u on u.id = a.user_id
      where t.organization_id = ${ctx.org.id} and t.deleted_at is null
        ${peopleIds ? sql`and a.user_id in (${sql.join((peopleIds.length ? peopleIds : ["-"]).map((x) => sql`${x}`), sql`, `)})` : sql``}
      group by a.user_id, u.name, u.email order by open desc`);
    const review = await tx
      .select({ id: t.id, number: t.number, title: t.title, updatedAt: t.updatedAt, reviewerId: t.reviewerId })
      .from(t)
      .where(and(base, eq(t.status, "in_review")))
      .limit(20);
    const progress = await tx.execute<{ id: string; name: string; color: string; total: number; done: number }>(sql`
      select p.id, p.name, p.color, count(t.id)::int as total, count(t.id) filter (where t.completed_at is not null)::int as done
      from projects p left join tasks t on t.project_id = p.id and t.deleted_at is null
      where p.organization_id = ${ctx.org.id} and p.archived_at is null group by p.id order by p.name`);
    const allowed = new Set((await tx.select({ id: schema.projects.id }).from(schema.projects).where(and(eq(schema.projects.organizationId, ctx.org.id), visibleProjects(v)))).map((r) => r.id));
    return { prefix, k: k!, load: [...load], review, progress: [...progress].filter((p) => allowed.has(p.id)) };
  });
  const tile = (label: string, value: string, tone = "") => (
    <div className={`${card} p-4`}><div className="text-[12px] font-semibold text-muted">{label}</div><div className={`text-[26px] leading-8 font-bold tnum ${tone}`}>{value}</div></div>
  );
  const max = Math.max(1, ...data.load.map((l) => l.open));
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <div>
        <h1 className="text-[22px] font-bold">Manager dashboard</h1>
        <p className="text-[13px] text-text2">{seesAll(v) ? "Everyone in the organisation" : "Your teams"} · live</p>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {tile("Open tasks", String(data.k.open))}
        {tile("Overdue", String(data.k.overdue), data.k.overdue ? "text-danger" : "")}
        {tile("Due in 7 days", String(data.k.dueWeek))}
        {tile("Done this week", String(data.k.doneWeek), "text-success")}
        {tile("Avg. time to finish", data.k.avgDays == null ? "—" : `${data.k.avgDays.toFixed(1)} d`)}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className={`${card} p-4`}>
          <h2 className="mb-3 text-[16px] font-bold">Workload by person</h2>
          <ul className="flex flex-col gap-2">
            {data.load.map((l) => (
              <li key={l.user_id} className="text-[13px]">
                <div className="flex justify-between"><span className="font-semibold">{l.name}</span><span className="tnum text-text2">{l.open} open{l.overdue ? <span className="text-danger"> · {l.overdue} late</span> : null}</span></div>
                <div className="mt-1 flex h-2 overflow-hidden rounded-full bg-well">
                  <span className="bg-brand" style={{ width: `${((l.open - l.overdue) / max) * 100}%` }} />
                  <span className="bg-danger" style={{ width: `${(l.overdue / max) * 100}%` }} />
                </div>
              </li>
            ))}
            {!data.load.length && <li className="text-[13px] text-muted">No assigned tasks yet.</li>}
          </ul>
        </section>
        <section className={`${card} p-4`}>
          <h2 className="mb-3 text-[16px] font-bold">Overdue by person</h2>
          <table className="w-full text-[13px]">
            <thead><tr className="text-left text-[12px] text-muted"><th className="pb-1">Person</th><th>Overdue</th><th>Oldest</th></tr></thead>
            <tbody>
              {data.load.filter((l) => l.overdue).map((l) => (
                <tr key={l.user_id} className="border-t border-border"><td className="py-1.5">{l.name}</td><td className="text-danger tnum">{l.overdue}</td><td className="text-text2">{l.oldest ? `${Math.max(0, Math.floor((Date.now() - new Date(l.oldest).getTime()) / 86400000))} days` : "—"}</td></tr>
              ))}
            </tbody>
          </table>
          {!data.load.some((l) => l.overdue) && <p className="text-[13px] text-muted">Nobody is late 🎉</p>}
        </section>
        <section className={`${card} p-4`}>
          <h2 className="mb-3 text-[16px] font-bold">Waiting for review</h2>
          <ul>
            {data.review.map((r) => (
              <li key={r.id} className="flex items-center gap-2 border-t border-border py-2 text-[13px] first:border-0">
                <span className="font-mono text-muted">{data.prefix}-{r.number}</span>
                <span className="flex-1 truncate">{r.title}</span>
                <span className="text-[12px] text-muted">{Math.round((Date.now() - r.updatedAt.getTime()) / 3600000)} h</span>
                <Link href={`/tasks/dashboard?t=${data.prefix}-${r.number}`} className="font-semibold text-brand-text">Review</Link>
              </li>
            ))}
            {!data.review.length && <li className="text-[13px] text-muted">Nothing waiting.</li>}
          </ul>
        </section>
        <section className={`${card} p-4`}>
          <h2 className="mb-3 text-[16px] font-bold">Project progress</h2>
          <ul className="flex flex-col gap-2">
            {data.progress.map((p) => (
              <li key={p.id} className="text-[13px]">
                <div className="flex justify-between"><Link href={`/tasks/p/${p.id}`} className="font-semibold hover:text-brand-text">{p.name}</Link><span className="tnum text-text2">{p.done}/{p.total} · {p.total ? Math.round((p.done / p.total) * 100) : 0}%</span></div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-well"><span className="block h-full" style={{ width: `${p.total ? (p.done / p.total) * 100 : 0}%`, background: p.color }} /></div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
