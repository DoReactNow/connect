import Link from "next/link";
import { redirect } from "next/navigation";
import { withOrg } from "@connect/db";
import { DASHBOARD_PERIODS, dashboardData, seesAll, type DashboardPeriod } from "@connect/db/tasks";
import { Initials } from "@/components/home/avatar";
import { photosFor } from "@/lib/photos";
import { Icon } from "@/components/icons";
import { btn } from "@/components/ui";
import { requireTasks } from "@/lib/tasks";
import { ProjectFilter } from "./project-filter";

export const dynamic = "force-dynamic";

type SP = { period?: string; project?: string; table?: string };

export default async function TaskDashboard({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const ctx = await requireTasks();
  if (!["owner", "admin", "manager"].includes(ctx.role)) redirect("/tasks");
  const v = ctx.viewer;
  const period = (sp.period && sp.period in DASHBOARD_PERIODS ? sp.period : "week") as DashboardPeriod;
  const projectId = sp.project && /^[0-9a-f-]{36}$/i.test(sp.project) ? sp.project : null;
  const asTable = sp.table === "1";
  const d = await withOrg(ctx.org.id, (tx) => dashboardData(tx, ctx.org.id, v, { period, projectId }));
  const photos = await photosFor(d.people.map((p) => p.userId));
  const per = DASHBOARD_PERIODS[period];
  const vs = period === "week" ? "vs last week" : period === "month" ? "vs previous 30 days" : "vs previous quarter";
  const href = (p: Partial<SP>) => {
    const q = new URLSearchParams();
    const next = { period, project: projectId ?? undefined, table: asTable ? "1" : undefined, ...p };
    if (next.period && next.period !== "week") q.set("period", next.period);
    if (next.project) q.set("project", next.project);
    if (next.table) q.set("table", next.table);
    const s = q.toString();
    return `/tasks/dashboard${s ? `?${s}` : ""}`;
  };
  const exportHref = `/tasks/dashboard/export?period=${period}${projectId ? `&project=${projectId}` : ""}`;

  const cardCls = "rounded-2xl border border-border bg-surface";
  type Tone = "neutral" | "danger" | "success" | "warning";
  const pill = (tone: Tone, text: string) => (
    <span className={`tnum inline-flex h-[22px] items-center rounded-full px-2 text-[11px] font-bold ${tone === "danger" ? "bg-danger-tint text-danger" : tone === "success" ? "bg-success-tint text-success" : tone === "warning" ? "bg-warn-tint text-warning" : "bg-hover text-text2"}`}>{text}</span>
  );
  // ▲/▼ against the previous period; `goodWhenUp` decides the colour
  const trend = (now: number, then: number, goodWhenUp: boolean, fmt: (n: number) => string = (n) => String(n)) => {
    const diff = now - then;
    if (!diff) return pill("neutral", `No change ${vs}`);
    const up = diff > 0;
    return pill(up === goodWhenUp ? "success" : "danger", `${up ? "▲" : "▼"} ${fmt(Math.abs(diff))} ${vs}`);
  };
  const k = d.kpi;
  const pct = k.donePrev ? Math.round(((k.done - k.donePrev) / k.donePrev) * 100) : null;
  const tile = (label: string, value: string, note: React.ReactNode, tone = "") => (
    <div className={`${cardCls} min-w-[160px] flex-1 p-[18px]`}>
      <div className="text-[13px] font-semibold text-text2">{label}</div>
      <div className={`tnum mt-1.5 text-[30px] leading-[38px] font-bold ${tone}`}>{value}</div>
      <div className="mt-1.5">{note}</div>
    </div>
  );
  const days = (iso: string | null) => {
    if (!iso) return "—";
    const n = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 86400000));
    return n === 0 ? "Today" : n === 1 ? "1 day" : `${n} days`;
  };
  const max = Math.max(1, ...d.people.map((l) => l.open));
  const seg = (p: DashboardPeriod) => (
    <Link key={p} href={href({ period: p })} aria-current={period === p ? "page" : undefined}
      className={`inline-flex h-8 items-center rounded-[8px] px-3 text-[13px] font-semibold ${period === p ? "bg-surface text-text shadow-sm" : "text-text2 hover:text-text"}`}>
      {DASHBOARD_PERIODS[p].label}
    </Link>
  );
  const scopeLabel = seesAll(v) ? "Everyone in the organisation" : "Your teams";
  const project = projectId ? d.projects.find((p) => p.id === projectId) : null;

  return (
    // Design board "Manager dashboard": full width, period switch, project filter, Export; KPIs with trends
    <div className="mx-auto flex max-w-[1400px] flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <Link href="/tasks" aria-label="Back to Tasks" title="Back to Tasks" className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] text-text2 hover:bg-hover"><Icon name="right" size={18} className="rotate-180" /></Link>
        <div className="mr-auto min-w-0">
          <h1 className="text-[22px] leading-7 font-bold">Manager dashboard</h1>
          <p className="mt-0.5 text-[13px] text-text2">{scopeLabel} · {d.people.length} {d.people.length === 1 ? "person" : "people"}{project ? ` · ${project.name}` : ""} · live</p>
        </div>
        <div role="group" aria-label="Period" className="inline-flex gap-0.5 rounded-[10px] bg-hover p-0.5">{(Object.keys(DASHBOARD_PERIODS) as DashboardPeriod[]).map(seg)}</div>
        <ProjectFilter projects={d.projects} value={projectId ?? ""} hrefBase={href({ project: undefined })} />
        <a href={exportHref} className={`${btn.secondary} h-9 gap-1.5 px-3 text-[13px]`} download><Icon name="download" size={15} />Export CSV</a>
      </div>

      <div className="flex flex-wrap gap-3">
        {tile("Open tasks", String(k.open), trend(k.open, k.openThen, false))}
        {tile("Overdue", String(k.overdue), trend(k.overdue, k.overdueThen, false), k.overdue ? "text-danger" : "")}
        {tile(period === "week" ? "Due this week" : `Due in the next ${per.days} days`, String(k.dueNext), pill("warning", `${k.dueToday} due today`))}
        {tile(period === "week" ? "Completed this week" : `Completed · ${per.label.toLowerCase()}`, String(k.done), pct == null ? trend(k.done, k.donePrev, true) : pill(pct >= 0 ? "success" : "danger", `${pct >= 0 ? "▲" : "▼"} ${Math.abs(pct)}% ${vs}`))}
        {tile("Avg. completion time", k.avgDays == null ? "—" : `${k.avgDays.toFixed(1)} d`, k.avgDays == null || k.avgDaysPrev == null ? pill("neutral", per.label) : trend(Math.round(k.avgDays * 10), Math.round(k.avgDaysPrev * 10), false, (n) => `${(n / 10).toFixed(1)} d`))}
      </div>

      <div className="flex flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-4">
          <section className={`${cardCls} p-5`} aria-labelledby="wl-h">
            <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1">
              <h2 id="wl-h" className="flex-1 text-[15px] font-bold">Workload by person</h2>
              <span className="inline-flex items-center gap-1.5 text-[12px] text-text2"><span className="h-2.5 w-2.5 rounded-[3px] bg-brand" />Open, on track</span>
              <span className="inline-flex items-center gap-1.5 text-[12px] text-text2"><span className="h-2.5 w-2.5 rounded-[3px] bg-danger" />Overdue</span>
              <Link href={href({ table: asTable ? undefined : "1" })} className="text-[12px] font-semibold text-brand-text">{asTable ? "View as chart" : "View as table"}</Link>
            </div>
            {asTable ? (
              <table className="w-full text-[13px]">
                <thead><tr className="text-left text-[12px] font-semibold text-text2"><th className="py-2 pr-3">Person</th><th className="px-3 py-2 text-right">Open</th><th className="px-3 py-2 text-right">On track</th><th className="px-3 py-2 text-right">Overdue</th><th className="py-2 pl-3 text-right">Done · {per.label.toLowerCase()}</th></tr></thead>
                <tbody>
                  {d.people.map((l) => (
                    <tr key={l.userId} className="border-t border-border">
                      <td className="py-2 pr-3"><span className="flex items-center gap-2 font-semibold"><Initials id={l.userId} name={l.name} image={photos.get(l.userId)} size={22} /><span className="truncate">{l.name}</span></span></td>
                      <td className="tnum px-3 py-2 text-right">{l.open}</td>
                      <td className="tnum px-3 py-2 text-right">{l.open - l.overdue}</td>
                      <td className={`tnum px-3 py-2 text-right ${l.overdue ? "font-semibold text-danger" : ""}`}>{l.overdue}</td>
                      <td className="tnum py-2 pl-3 text-right">{l.donePeriod}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <ul className="flex flex-col">
                {d.people.map((l) => (
                  <li key={l.userId} className="flex h-[30px] items-center gap-3 text-[13px]">
                    <span className="flex w-[170px] flex-none items-center gap-2 font-semibold"><Initials id={l.userId} name={l.name} image={photos.get(l.userId)} size={22} /><span className="truncate">{l.name}</span></span>
                    <span className="flex h-[14px] flex-1 gap-0.5" title={`${l.name}: ${l.open - l.overdue} open on track, ${l.overdue} overdue`}>
                      {l.open - l.overdue > 0 && <span className={`h-full bg-brand ${l.overdue ? "rounded-l-[4px]" : "rounded-[4px]"}`} style={{ width: `${((l.open - l.overdue) / max) * 100}%` }} />}
                      {l.overdue > 0 && <span className={`h-full bg-danger ${l.open - l.overdue > 0 ? "rounded-r-[4px]" : "rounded-[4px]"}`} style={{ width: `${(l.overdue / max) * 100}%` }} />}
                    </span>
                    <span className="tnum w-[72px] flex-none text-right text-[12px] text-text2">{l.open}{l.overdue ? ` · ${l.overdue} late` : ""}</span>
                  </li>
                ))}
              </ul>
            )}
            {!d.people.length && <p className="text-[13px] text-muted">No assigned tasks yet.</p>}
          </section>

          <section className={`${cardCls} overflow-hidden`} aria-labelledby="od-h">
            <h2 id="od-h" className="px-5 pt-[18px] pb-1.5 text-[15px] font-bold">Overdue by person</h2>
            <div className="overflow-x-auto px-2 pb-2">
              <table className="w-full text-[13px]">
                <thead><tr className="text-left text-[12px] font-semibold text-text2"><th className="px-3 py-2">Person</th><th className="px-3 py-2">Overdue</th><th className="px-3 py-2">Oldest</th><th className="px-3 py-2">Most urgent</th></tr></thead>
                <tbody>
                  {d.people.filter((l) => l.overdue).sort((a, b) => b.overdue - a.overdue).map((l) => (
                    <tr key={l.userId} className="border-t border-border">
                      <td className="px-3 py-2"><span className="flex items-center gap-2 font-semibold"><Initials id={l.userId} name={l.name} image={photos.get(l.userId)} size={22} /><span className="truncate">{l.name}</span></span></td>
                      <td className="px-3 py-2">{pill("danger", String(l.overdue))}</td>
                      <td className="px-3 py-2 text-text2">{days(l.oldestOverdue)}</td>
                      <td className="max-w-[260px] px-3 py-2">{l.urgentKey ? <Link href={href({}) + `${href({}).includes("?") ? "&" : "?"}t=${l.urgentKey}`} className="block truncate font-medium hover:text-brand-text">{l.urgentTitle}</Link> : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!d.people.some((l) => l.overdue) && <p className="px-3 py-3 text-[13px] text-muted">Nobody is late.</p>}
            </div>
          </section>
        </div>

        <div className="flex w-full min-w-0 flex-[1_1_340px] flex-col gap-4 lg:max-w-[420px]">
          <section className={`${cardCls} p-[18px]`} aria-labelledby="rv-h">
            <h2 id="rv-h" className="mb-2.5 text-[15px] font-bold">Waiting for review</h2>
            <ul>
              {d.review.map((r) => {
                const h = Math.max(0, Math.round((Date.now() - r.updatedAt.getTime()) / 3600000));
                return (
                  <li key={r.id} className="flex items-center gap-2.5 rounded-[10px] px-1.5 py-2 hover:bg-hover">
                    {r.assigneeId ? <Initials id={r.assigneeId} name={d.people.find((p) => p.userId === r.assigneeId)?.name ?? "?"} image={photos.get(r.assigneeId)} size={26} /> : <span className="h-[26px] w-[26px] flex-none rounded-full bg-hover" />}
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-[13px] font-semibold">{r.title}</span>
                      <span className="tnum text-[12px] text-muted">{r.key} · waiting {h < 24 ? `${h} h` : `${Math.round(h / 24)} ${Math.round(h / 24) === 1 ? "day" : "days"}`}</span>
                    </span>
                    <Link href={`${href({})}${href({}).includes("?") ? "&" : "?"}t=${r.key}`} className={`${btn.secondary} h-7 px-2.5 text-[12px]`}>Review</Link>
                  </li>
                );
              })}
              {!d.review.length && <li className="px-1.5 py-3 text-[13px] text-muted">Nothing waiting.</li>}
            </ul>
          </section>
          <section className={`${cardCls} p-[18px]`} aria-labelledby="pp-h">
            <h2 id="pp-h" className="mb-3 text-[15px] font-bold">Project progress</h2>
            <ul className="flex flex-col gap-3.5">
              {d.progress.map((p) => {
                const pc = p.total ? Math.round((p.done / p.total) * 100) : 0;
                return (
                  <li key={p.id} className="text-[13px]">
                    <div className="mb-1.5 flex items-center gap-2"><span className="h-2 w-2 rounded-[3px]" style={{ background: p.color }} /><Link href={`/tasks/p/${p.id}`} className="flex-1 truncate font-semibold hover:text-brand-text">{p.name}</Link><span className="tnum text-text2">{p.done}/{p.total} · {pc}%</span></div>
                    <div role="progressbar" aria-label={`${p.name} progress`} aria-valuenow={pc} aria-valuemin={0} aria-valuemax={100} className="h-2 overflow-hidden rounded-full bg-hover"><span className="block h-full rounded-full bg-brand" style={{ width: `${pc}%` }} /></div>
                  </li>
                );
              })}
              {!d.progress.length && <li className="text-[13px] text-muted">No projects yet.</li>}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
