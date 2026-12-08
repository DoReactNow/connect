import Link from "next/link";
import { getDb, isFeatureOn, withOrg } from "@connect/db";
import { dashboardScope, dayBounds, lastActive, peopleStats } from "@connect/db/home";
import { hiddenEmailIds, officeCards } from "@connect/db/people";
import { Initials } from "@/components/home/avatar";
import { card } from "@/components/ui";
import { fmtDuration } from "@/lib/lead-stats";
import { requirePermission } from "@/lib/require-permission";
import { userTimezone } from "@/lib/tasks";
import { getTimePrefs } from "@/lib/time-prefs";
import { photosFor } from "@/lib/photos";
import { getT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

/**
 * Manager dashboard (Phase 5): one row per person. Managers see their direct reports only (people in teams they
 * manage); owners and admins see everyone. Default rule — Amit to confirm (docs/PHASE5.md).
 * Who may open it: "See the manager dashboards" (Settings → Roles); what it shows still depends on the role above.
 */
export default async function TeamDashboard({ searchParams }: { searchParams: Promise<{ sort?: string; dept?: string }> }) {
  const { sort, dept } = await searchParams;
  const tr = await getT();
  const { user, org, role, perms } = await requirePermission("view_dashboard");
  const db = getDb();
  const [leadsOn, tasksOn] = await Promise.all([isFeatureOn(db, org.id, "leads"), isFeatureOn(db, org.id, "tasks")]);
  const { scope, stats, tz, since, cards, hidden } = await withOrg(org.id, async (tx) => {
    const tz = await userTimezone(tx, user.id);
    const { weekStart } = dayBounds(tz, new Date(), (await getTimePrefs(user.id)).weekStart);
    const scope = await dashboardScope(tx, org.id, user.id, role);
    return {
      scope, tz, since: weekStart,
      stats: await peopleStats(tx, org.id, scope.userIds, { since: weekStart, leadsOn }),
      // Office profile: title · department · office under names, and the email privacy choice (managers aren't admins)
      cards: await officeCards(tx, org.id, scope.userIds),
      hidden: await hiddenEmailIds(tx, org.id, { userId: user.id, role }),
    };
  });
  const active = await lastActive(db, org.id, scope.userIds);
  const photos = await photosFor(scope.userIds);
  const NONE = "__none";
  const deptOf = (id: string) => cards.get(id)?.department ?? null;
  const departments = [...new Set(stats.map((r) => deptOf(r.userId)).filter((d): d is string => Boolean(d)))].sort((a, b) => a.localeCompare(b));
  const hasUndepartmented = stats.some((r) => !deptOf(r.userId));
  const deptFilter = dept && (dept === NONE || departments.includes(dept)) ? dept : "";
  const filtered = deptFilter ? stats.filter((r) => (deptFilter === NONE ? !deptOf(r.userId) : deptOf(r.userId) === deptFilter)) : stats;
  const rows = [...filtered].sort((a, b) =>
    sort === "overdue" ? b.overdue - a.overdue : sort === "done" ? b.doneWeek - a.doneWeek : sort === "active" ? (active.get(b.userId)?.getTime() ?? 0) - (active.get(a.userId)?.getTime() ?? 0) : a.name.localeCompare(b.name),
  );
  const sum = (k: "open" | "overdue" | "doneWeek" | "leadsReplied" | "leadsMissed") => rows.reduce((a, r) => a + r[k], 0);
  const replied = rows.filter((r) => r.avgReplySecs != null);
  const teamAvg = replied.length ? Math.round(replied.reduce((a, r) => a + r.avgReplySecs! * r.leadsReplied, 0) / Math.max(1, replied.reduce((a, r) => a + r.leadsReplied, 0))) : null;
  const ago = (d?: Date) => {
    if (!d) return "—";
    const m = Math.round((Date.now() - d.getTime()) / 60000);
    return m < 2 ? "Just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
  };
  const tile = (label: string, value: string, tone = "") => (
    <div className={`${card} p-4`}><div className="text-[12px] font-semibold text-muted">{label}</div><div className={`text-[26px] leading-8 font-bold tnum ${tone}`}>{value}</div></div>
  );
  const th = "px-3 py-2 text-left text-[12px] font-semibold text-muted whitespace-nowrap";
  const td = "px-3 py-2.5 border-t border-border tnum whitespace-nowrap";
  const qs = (p: { sort?: string; dept?: string }) => {
    const q = new URLSearchParams();
    if (p.sort) q.set("sort", p.sort);
    if (p.dept) q.set("dept", p.dept);
    const s = q.toString();
    return `/team${s ? `?${s}` : ""}`;
  };
  const sortLink = (k: string, label: string) => <Link href={qs({ sort: k, dept: deptFilter })} className={`rounded-md px-2 py-1 text-[12px] font-semibold ${(sort ?? "") === k ? "bg-tint text-brand-text" : "text-text2 hover:bg-hover"}`}>{label}</Link>;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <h1 className="text-[22px] font-bold">Team dashboard</h1>
          <p className="text-[13px] text-text2">
            {scope.mode === "everyone" ? "Everyone in the organisation" : "Your direct reports"} · this week since {new Intl.DateTimeFormat("en-IN", { timeZone: tz, weekday: "short", day: "numeric", month: "short" }).format(since)}
            {tasksOn && perms.has("use_tasks") && <> · <Link href="/tasks/dashboard" className="font-semibold text-brand-text">Task dashboard</Link></>}
            {leadsOn && <> · <Link href="/leads/dashboard" className="font-semibold text-brand-text">Leads dashboard</Link></>}
          </p>
        </div>
      </div>

      {scope.mode === "reports" && !stats.length ? (
        <section className={`${card} p-8 text-center`}>
          <p className="font-semibold">No direct reports yet</p>
          <p className="mt-1 text-[13px] text-text2">You’ll see people here once an admin makes you a manager of a team (Settings → Teams &amp; locations) and adds members to it.</p>
        </section>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {tile("Open tasks", String(sum("open")))}
            {tile("Overdue", String(sum("overdue")), sum("overdue") ? "text-danger" : "")}
            {tile("Done this week", String(sum("doneWeek")), "text-success")}
            {leadsOn ? tile("Avg. first reply (leads)", fmtDuration(teamAvg)) : tile("People", String(rows.length))}
          </div>
          <section className={`${card} overflow-hidden`}>
            <div className="flex flex-wrap items-center gap-1 px-4 pt-3 pb-2">
              <h2 className="mr-2 text-[16px] font-bold">People</h2>
              <span className="text-[12px] text-muted">Sort:</span>
              {sortLink("", "Name")}
              {sortLink("overdue", "Overdue")}
              {sortLink("done", "Done")}
              {sortLink("active", "Last active")}
            </div>
            {departments.length > 0 && (
              <div className="flex flex-wrap items-center gap-1 px-4 pb-2">
                <span className="mr-1 text-[12px] text-muted">{tr("home.people.department")}:</span>
                {[["", tr("home.people.allDepartments")] as const, ...departments.map((d) => [d, d] as const), ...(hasUndepartmented ? [[NONE, tr("home.people.noDepartment")] as const] : [])].map(([k, label]) => (
                  <Link key={k || "all"} href={qs({ sort, dept: k })} className={`rounded-full px-2.5 py-1 text-[12px] font-semibold ${deptFilter === k ? "bg-tint text-brand-text" : "text-text2 shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover"}`}>{label}</Link>
                ))}
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr>
                    <th className={th}>Person</th>
                    <th className={th}>Open</th>
                    <th className={th}>Overdue</th>
                    <th className={th}>In review</th>
                    <th className={th}>Done this week</th>
                    {leadsOn && <><th className={th}>Leads open</th><th className={th}>Replied (week)</th><th className={th}>Avg. reply</th><th className={th}>Missed limit</th></>}
                    <th className={th}>Last active</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.userId}>
                      <td className="border-t border-border px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <Initials id={r.userId} name={r.name} image={photos.get(r.userId)} size={32} />
                          <div className="min-w-0">
                            <span className="block truncate font-semibold">{r.name}</span>
                            <div className="truncate text-[12px] text-text2">{[r.title, deptOf(r.userId)].filter(Boolean).join(" · ") || r.teams.join(", ") || (hidden.has(r.userId) ? "" : r.email)}</div>
                            {(cards.get(r.userId)?.location || (deptOf(r.userId) && r.teams.length > 0)) && (
                              <div className="truncate text-[12px] text-muted">{[cards.get(r.userId)?.location, deptOf(r.userId) ? r.teams.join(", ") : null].filter(Boolean).join(" · ")}</div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className={td}>{r.open}</td>
                      <td className={`${td} ${r.overdue ? "font-semibold text-danger" : "text-muted"}`}>{r.overdue}</td>
                      <td className={td}>{r.inReview || <span className="text-muted">0</span>}</td>
                      <td className={`${td} ${r.doneWeek ? "text-success" : "text-muted"}`}>{r.doneWeek}</td>
                      {leadsOn && (
                        <>
                          <td className={td}>{r.leadsOpen}</td>
                          <td className={td}>{r.leadsReplied}</td>
                          <td className={td}>{fmtDuration(r.avgReplySecs)}</td>
                          <td className={`${td} ${r.leadsMissed ? "text-danger" : "text-muted"}`}>{r.leadsMissed}</td>
                        </>
                      )}
                      <td className={`${td} text-text2`}>{ago(active.get(r.userId))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <p className="text-[12px] text-muted">Numbers are for helping people, not ranking them. Overdue counts open tasks past their due date; reply time is from when the lead arrived to the first reply.</p>
        </>
      )}
    </div>
  );
}
