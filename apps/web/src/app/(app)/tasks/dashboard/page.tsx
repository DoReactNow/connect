import Link from "next/link";
import { redirect } from "next/navigation";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { schema, withOrg } from "@connect/db";
import { seesAll, taskPrefix, visibleProjects, visibleTasks } from "@connect/db/tasks";
import { btn } from "@/components/ui";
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
  const cardCls = "rounded-2xl border border-border bg-surface";
  const sub = (tone: "neutral" | "danger" | "success" | "warning", text: string) => (
    <span className={`tnum inline-flex h-[22px] items-center rounded-full px-2 text-[11px] font-bold ${tone === "danger" ? "bg-danger-tint text-danger" : tone === "success" ? "bg-success-tint text-success" : tone === "warning" ? "bg-warn-tint text-warning" : "bg-hover text-text2"}`}>{text}</span>
  );
  const tile = (label: string, value: string, note: React.ReactNode, tone = "") => (
    <div className={`${cardCls} p-4`}>
      <div className="text-[13px] font-semibold text-text2">{label}</div>
      <div className={`tnum my-1.5 text-[28px] leading-8 font-bold ${tone}`}>{value}</div>
      {note}
    </div>
  );
  const ini = (n: string) => n.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const face = (n: string) => <span className="inline-flex h-[22px] w-[22px] flex-none items-center justify-center rounded-full bg-tint text-[9px] font-bold text-brand-text">{ini(n)}</span>;
  const max = Math.max(1, ...data.load.map((l) => l.open));
  return (
    // Design board "Manager dashboard"
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-[22px] leading-7 font-bold">Manager dashboard</h1>
        <p className="mt-0.5 text-[13px] text-text2">{seesAll(v) ? "Everyone in the organisation" : "Your teams"} · live</p>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {tile("Open tasks", String(data.k.open), sub("neutral", "Across all projects"))}
        {tile("Overdue", String(data.k.overdue), sub(data.k.overdue ? "danger" : "success", data.k.overdue ? "Needs attention" : "All on time"), data.k.overdue ? "text-danger" : "")}
        {tile("Due in 7 days", String(data.k.dueWeek), sub("warning", "This week"))}
        {tile("Done this week", String(data.k.doneWeek), sub("success", "Last 7 days"))}
        {tile("Avg. time to finish", data.k.avgDays == null ? "—" : `${data.k.avgDays.toFixed(1)} d`, sub("neutral", "Last 30 days"))}
      </div>
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-4">
          <section className={`${cardCls} p-5`}>
            <div className="mb-3.5 flex items-center gap-4">
              <h2 className="flex-1 text-[15px] font-bold">Workload by person</h2>
              <span className="inline-flex items-center gap-1.5 text-[12px] text-text2"><span className="h-2.5 w-2.5 rounded-[3px] bg-brand" />Open, on track</span>
              <span className="inline-flex items-center gap-1.5 text-[12px] text-text2"><span className="h-2.5 w-2.5 rounded-[3px] bg-danger" />Overdue</span>
            </div>
            <ul className="flex flex-col gap-3">
              {data.load.map((l) => (
                <li key={l.user_id} className="flex items-center gap-3 text-[13px]">
                  <span className="flex w-[150px] flex-none items-center gap-2 font-semibold">{face(l.name)}<span className="truncate">{l.name}</span></span>
                  <span className="flex h-3 flex-1 overflow-hidden rounded-full bg-hover">
                    <span className="h-full bg-brand" style={{ width: `${((l.open - l.overdue) / max) * 100}%` }} />
                    <span className="h-full bg-danger" style={{ width: `${(l.overdue / max) * 100}%` }} />
                  </span>
                  <span className="tnum w-[70px] flex-none text-right text-text2">{l.open}{l.overdue ? ` · ${l.overdue} late` : ""}</span>
                </li>
              ))}
              {!data.load.length && <li className="text-[13px] text-muted">No assigned tasks yet.</li>}
            </ul>
          </section>
          <section className={`${cardCls} overflow-hidden`}>
            <h2 className="px-5 pt-[18px] pb-2 text-[15px] font-bold">Overdue by person</h2>
            <div className="px-2 pb-2">
              <table className="w-full text-[14px]">
                <thead><tr className="text-left text-[12px] font-semibold text-text2"><th className="px-3 py-2">Person</th><th className="px-3 py-2">Overdue</th><th className="px-3 py-2">Oldest</th></tr></thead>
                <tbody>
                  {data.load.filter((l) => l.overdue).map((l) => (
                    <tr key={l.user_id} className="border-t border-border">
                      <td className="px-3 py-2.5"><span className="flex items-center gap-2 font-semibold">{face(l.name)}{l.name}</span></td>
                      <td className="px-3 py-2.5"><span className="tnum inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-danger-tint px-1.5 text-[12px] font-bold text-danger">{l.overdue}</span></td>
                      <td className="px-3 py-2.5 text-text2">{l.oldest ? (() => { const d = Math.max(0, Math.floor((Date.now() - new Date(l.oldest).getTime()) / 86400000)); return d === 0 ? "Today" : d === 1 ? "1 day" : `${d} days`; })() : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!data.load.some((l) => l.overdue) && <p className="px-3 py-3 text-[13px] text-muted">Nobody is late 🎉</p>}
            </div>
          </section>
        </div>
        <div className="flex w-full min-w-0 flex-[1_1_320px] flex-col gap-4 lg:max-w-[380px]">
          <section className={`${cardCls} overflow-hidden`}>
            <h2 className="px-5 pt-[18px] pb-2 text-[15px] font-bold">Waiting for review</h2>
            <ul className="px-2 pb-2">
              {data.review.map((r) => {
                const h = Math.round((Date.now() - r.updatedAt.getTime()) / 3600000);
                return (
                  <li key={r.id} className="flex items-center gap-3 rounded-[10px] px-3 py-2.5 hover:bg-hover">
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-[14px] font-semibold">{r.title}</span>
                      <span className="tnum font-mono text-[11px] text-muted">{data.prefix}-{r.number} · waiting {h < 24 ? `${h} h` : `${Math.round(h / 24)} days`}</span>
                    </span>
                    <Link href={`/tasks/dashboard?t=${data.prefix}-${r.number}`} className={`${btn.secondary} h-[30px] px-2.5 text-[12px]`}>Review</Link>
                  </li>
                );
              })}
              {!data.review.length && <li className="px-3 py-4 text-[13px] text-muted">Nothing waiting.</li>}
            </ul>
          </section>
          <section className={`${cardCls} p-5`}>
            <h2 className="mb-3 text-[15px] font-bold">Project progress</h2>
            <ul className="flex flex-col gap-3">
              {data.progress.map((p) => (
                <li key={p.id} className="text-[13px]">
                  <div className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: p.color }} /><Link href={`/tasks/p/${p.id}`} className="flex-1 truncate font-semibold hover:text-brand-text">{p.name}</Link><span className="tnum text-text2">{p.done}/{p.total} · {p.total ? Math.round((p.done / p.total) * 100) : 0}%</span></div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-hover"><span className="block h-full rounded-full bg-brand" style={{ width: `${p.total ? (p.done / p.total) * 100 : 0}%` }} /></div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
