import Link from "next/link";
import { redirect } from "next/navigation";
import { withOrg } from "@connect/db";
import { getLeadSettings } from "@connect/db/leads";
import { btn } from "@/components/ui";
import { Icon } from "@/components/icons";
import { Avatar } from "@/components/settings-ui";
import { LeadsTabs, SiteBadge } from "@/components/leads/leads-head";
import { filterOptions, filtersFrom, fmtTime, requireLeads } from "@/lib/leads";
import { CustomDates } from "@/components/leads/custom-dates";
import { LeadFilterBar } from "@/components/leads/lead-filters";
import { fmtDuration, fmtUsd, leadStats, pct, periodFrom, RANGES } from "@/lib/lead-stats";
import { getTimePrefs } from "@/lib/time-prefs";

export const dynamic = "force-dynamic";
const TZ = "Asia/Kolkata";

function health(s: { lastReceivedAt: Date | null; syncEnabled: boolean; lastSyncOkAt: Date | null; lastSyncErrorAt: Date | null }) {
  const silentH = s.lastReceivedAt ? (Date.now() - s.lastReceivedAt.getTime()) / 3600000 : Infinity;
  const syncBad = s.syncEnabled && s.lastSyncErrorAt && (!s.lastSyncOkAt || s.lastSyncErrorAt > s.lastSyncOkAt);
  if (syncBad) return { ok: false, text: "Sync to site failing" };
  if (silentH === Infinity) return { ok: null, text: "No leads received yet" };
  if (silentH > 48) return { ok: false, text: `No leads in ${Math.round(silentH / 24)} days` };
  return { ok: true, text: `Receiving${s.syncEnabled ? " · sync OK" : ""}` };
}

export default async function LeadDashboard({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { org, user, scope } = await requireLeads();
  const { clock } = await getTimePrefs(user.id);
  // Lead access: the dashboard is for anyone who sees more than their own leads; numbers only cover what they see
  if (scope.level === "own") redirect("/leads");
  const canManage = true;
  const chosen = periodFrom(sp);
  const { range } = chosen;
  const filters = { ...filtersFrom(sp), q: undefined, status: undefined };
  const { stats, limit, options } = await withOrg(org.id, async (tx) => {
    const settings = await getLeadSettings(tx, org.id);
    return { stats: await leadStats(tx, chosen, settings, scope, filters), limit: settings.replyLimitMinutes, options: await filterOptions(tx, org.id, scope) };
  });
  const fq = (["source", "team", "loc", "agent", "st"] as const).map((k) => (sp[k] ? `&${k}=${encodeURIComponent(sp[k]!)}` : "")).join("");
  const t = stats.totals;
  const period = { shift: "tonight", week: "this week", month: "this month", quarter: "last 90 days", year: "last 12 months", all: "all time", custom: "these dates" }[range];
  const th = "px-3 py-2 text-left text-[12px] font-semibold text-text2";
  const td = "border-t border-border px-3 py-2.5 tnum";
  const dates = range === "custom" ? `${chosen.from ? `&from=${chosen.from}` : ""}${chosen.to ? `&to=${chosen.to}` : ""}` : "";
  const exportHref = `/leads/export?range=${range}${dates}${fq}`;
  const cardCls = "rounded-2xl border border-border bg-surface";
  const seg = (on: boolean) => `inline-flex h-8 items-center rounded-[8px] px-3 text-[13px] font-semibold ${on ? "bg-surface text-text shadow-sm" : "text-text2 hover:text-text"}`;
  const subPill = (tone: "neutral" | "danger" | "success", text: string) =>
    text ? <span className={`tnum inline-flex h-[22px] items-center rounded-full px-2 text-[11px] font-bold ${tone === "danger" ? "bg-danger-tint text-danger" : tone === "success" ? "bg-success-tint text-success" : "bg-hover text-text2"}`}>{text}</span> : null;
  const max = Math.max(1, ...stats.bySource.map((b) => b.total));
  const late = (due: Date) => { const m = Math.max(0, Math.round((Date.now() - due.getTime()) / 60000)); return m < 60 ? `${m}m` : m < 2880 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${Math.floor(m / 1440)}d`; };

  return (
    // Design board "Lead dashboard"
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[240px] flex-1">
          <h1 className="text-[24px] leading-[30px] font-bold">Lead dashboard</h1>
          <p className="tnum mt-0.5 text-[13px] text-text2">{range === "shift" ? "Tonight’s shift · live · " : ""}{stats.window.start.getTime() === 0 ? "Up to " : `${fmtTime(stats.window.start, TZ, true, clock)} – `}{fmtTime(stats.window.end, TZ, true, clock)} IST</p>
        </div>
        <LeadsTabs active="dashboard" canManage={canManage} />
        <div role="group" aria-label="Period" className="inline-flex flex-wrap gap-0.5 rounded-[10px] bg-hover p-0.5">
          {(Object.keys(RANGES) as (keyof typeof RANGES)[]).map((r) => (
            <Link key={r} href={`/leads/dashboard?range=${r}${fq}`} aria-current={range === r ? "true" : undefined} className={seg(range === r)}>{RANGES[r]}</Link>
          ))}
          <CustomDates key={dates} from={chosen.from} to={chosen.to} keep={fq} on={range === "custom"} />
        </div>
        {scope.canExport && <a href={exportHref} className={`${btn.secondary} h-9 gap-1.5 px-3 text-[13px]`}><Icon name="download" size={15} />Export</a>}
      </div>
      <LeadFilterBar align="left" path="/leads/dashboard" keep={{ range, from: chosen.from, to: chosen.to }} showStatus={false} showDates={false} values={{ source: sp.source, team: sp.team, loc: sp.loc, agent: sp.agent, st: sp.st }} options={options} />

      <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {([
          [`New leads ${period}`, String(t.total), subPill("neutral", stats.bySource.map((b) => `${b.total} ${b.short}`).join(" · "))],
          ["Unanswered past limit", String(stats.pastLimit.length), subPill(stats.pastLimit.length ? "danger" : "success", stats.pastLimit.length ? "Needs action now" : "All clear")],
          ["Median first reply", fmtDuration(t.median), subPill("success", `Limit ${limit} min`)],
          ["Quoted", String(t.quoted), subPill("neutral", t.total ? `${Math.round((t.quoted / t.total) * 100)}% of ${period}` : "")],
          [`Sales ${period}`, String(t.won), subPill("success", t.total ? `${pct(t.converted, t.total)} of new leads bought` : "")],
          [`Revenue ${period}`, fmtUsd(t.revenue), subPill("neutral", "From website leads")],
        ] as const).map(([k, v, sub], i) => (
          <div key={k} className={`${cardCls} p-4`}>
            <dt className="text-[13px] font-semibold text-text2">{k}</dt>
            <dd className={`tnum my-1.5 text-[28px] leading-8 font-bold ${i === 1 && stats.pastLimit.length ? "text-danger" : ""}`}>{v}</dd>
            <dd>{sub}</dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-4">
          <section className={`${cardCls} p-5`}>
            <div className="mb-3.5 flex items-center gap-4">
              <h2 className="flex-1 text-[15px] font-bold">Leads by website · {period}</h2>
              <span className="inline-flex items-center gap-1.5 text-[12px] text-text2"><span className="h-2.5 w-2.5 rounded-[3px] bg-brand" />In time</span>
              <span className="inline-flex items-center gap-1.5 text-[12px] text-text2"><span className="h-2.5 w-2.5 rounded-[3px] bg-danger" />Past limit</span>
            </div>
            <ul className="flex flex-col gap-3">
              {stats.bySource.map((b) => (
                <li key={b.sourceId} className="flex items-center gap-3 text-[13px]">
                  <span className="flex w-[180px] flex-none items-center gap-2 font-semibold"><SiteBadge short={b.short} name={b.name} size={20} /><span className="truncate">{b.name}</span></span>
                  <span className="flex h-3 flex-1 overflow-hidden rounded-full bg-hover" aria-label={`${b.total} leads, ${b.answered} answered, ${b.late} past limit`}>
                    <span className="h-full bg-brand" style={{ width: `${(Math.max(0, b.total - b.late) / max) * 100}%` }} />
                    <span className="h-full bg-danger" style={{ width: `${(b.late / max) * 100}%` }} />
                  </span>
                  <span className="tnum w-[90px] flex-none text-right text-text2">{b.total}{b.late ? ` · ${b.late} late` : ""}</span>
                </li>
              ))}
              {!stats.bySource.length && <li className="text-[13px] text-muted">No leads in this period.</li>}
            </ul>
          </section>

          <section className={`${cardCls} overflow-hidden`}>
            <h2 className="px-5 pt-[18px] pb-2 text-[15px] font-bold">Sales by website · {period}</h2>
            <div className="overflow-x-auto px-2 pb-2">
              <table className="w-full text-[14px]">
                <thead><tr><th className={th}>Website</th><th className={th}>New leads</th><th className={th}>Of those, bought</th><th className={th}>Sales</th><th className={th}>Revenue</th></tr></thead>
                <tbody>
                  {stats.bySource.map((b) => (
                    <tr key={b.sourceId}>
                      <td className={`${td} font-semibold`}><span className="inline-flex items-center gap-2"><SiteBadge short={b.short} name={b.name} size={20} />{b.name}</span></td>
                      <td className={td}>{b.total}</td>
                      <td className={td}>{b.converted}{b.total ? ` · ${pct(b.converted, b.total)}` : ""}</td>
                      <td className={td}>{b.won}</td>
                      <td className={td}>{fmtUsd(b.revenue)}</td>
                    </tr>
                  ))}
                  {!stats.bySource.length && <tr><td className={`${td} text-muted`} colSpan={5}>No leads in this period.</td></tr>}
                </tbody>
              </table>
            </div>
            <p className="border-t border-border px-5 py-3 text-[12px] text-text2">Sales and revenue count on the day the customer bought, even if the lead came in earlier. “Of those, bought” is how many of the new leads have bought so far.</p>
          </section>

          <section className={`${cardCls} overflow-hidden`}>
            <h2 className="px-5 pt-[18px] pb-2 text-[15px] font-bold">By salesperson · {period}</h2>
            <div className="overflow-x-auto px-2 pb-2">
              <table className="w-full text-[14px]">
                <thead><tr><th className={th}>Person</th><th className={th}>Assigned</th><th className={th}>Median first reply</th><th className={th}>Missed limit</th><th className={th}>Quoted</th><th className={th}>Sales</th><th className={th}>Revenue</th></tr></thead>
                <tbody>
                  {stats.byPerson.map((p) => (
                    <tr key={p.userId ?? "none"}>
                      <td className={`${td} font-semibold`}>{p.userId ? <span className="inline-flex items-center gap-2"><Avatar name={p.name ?? ""} size={22} />{p.name}</span> : <span className="text-danger">Unassigned</span>}</td>
                      <td className={td}>{p.assigned}</td>
                      <td className={td}>{fmtDuration(p.median)}</td>
                      <td className={td}><span className={`inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full px-1.5 text-[12px] font-bold ${p.missed ? "bg-danger-tint text-danger" : "bg-success-tint text-success"}`}>{p.missed}</span></td>
                      <td className={td}>{p.quoted}</td>
                      <td className={td}>{p.won}</td>
                      <td className={td}>{fmtUsd(p.revenue)}</td>
                    </tr>
                  ))}
                  {!stats.byPerson.length && <tr><td className={`${td} text-muted`} colSpan={7}>No leads in this period.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>

          {stats.calls && (
            <section className={`${cardCls} overflow-hidden`}>
              <h2 className="px-5 pt-[18px] pb-2 text-[15px] font-bold">Calls by salesperson · {period}</h2>
              <div className="overflow-x-auto px-2 pb-2">
                <table className="w-full text-[14px]">
                  <thead><tr><th className={th}>Person</th><th className={th}>Leads called</th><th className={th}>Median time to call</th><th className={th}>Within {stats.calls.tapSeconds}s</th><th className={th}>Spoke</th><th className={th}>No answer</th><th className={th}>Wrong number</th><th className={th}>Still talking</th><th className={th}>Timer ran out</th><th className={th}>Not tapped</th><th className={th}>Sold</th></tr></thead>
                  <tbody>
                    {stats.calls.people.map((p) => (
                      <tr key={p.userId}>
                        <td className={`${td} font-semibold whitespace-nowrap`}><span className="inline-flex items-center gap-2"><Avatar name={p.name} size={22} />{p.name}</span></td>
                        <td className={td}>{p.leads}</td>
                        <td className={td}>{fmtDuration(p.wait)}</td>
                        <td className={td}>{pct(p.inTime, p.timed)}</td>
                        <td className={td}>{p.spoke}</td>
                        <td className={td}>{p.noAnswer}</td>
                        <td className={td}>{p.wrong}</td>
                        <td className={td}>{p.extended}</td>
                        <td className={`${td} ${p.ranOut ? "font-semibold text-danger" : ""}`}>{p.ranOut}</td>
                        <td className={`${td} ${p.notTapped ? "font-semibold text-danger" : ""}`}>{p.notTapped}</td>
                        <td className={td}>{p.sales}</td>
                      </tr>
                    ))}
                    {!stats.calls.people.length && <tr><td className={`${td} text-muted`} colSpan={11}>No calls in this period.</td></tr>}
                  </tbody>
                </table>
              </div>
              <p className="border-t border-border px-5 py-3 text-[12px] text-text2">Counts what agents tapped, not the phone line itself. “Timer ran out” is calls where nobody said what happened in time. “Not tapped” is new leads given to them without a tap on Call customer.</p>
            </section>
          )}
        </div>

        <div className="flex w-full min-w-0 flex-[1_1_320px] flex-col gap-4 lg:max-w-[380px]">
          <section className={`${cardCls} overflow-hidden`}>
            <h2 className="flex items-center gap-2 px-5 pt-[18px] pb-2 text-[15px] font-bold">Past the time limit {stats.pastLimit.length > 0 && <span className="tnum inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-danger px-[5px] text-[11px] font-bold text-white">{stats.pastLimit.length}</span>}</h2>
            <ul className="px-2 pb-2">
              {stats.pastLimit.map((l) => (
                <li key={l.id} className="flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-[14px] hover:bg-hover">
                  <SiteBadge short={l.short} size={28} />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold leading-5 break-words" title={l.name || "Customer"}>{l.name || "Customer"}</div>
                    <div className="truncate text-[12px] text-text2">LD-{l.number}{[l.vehicle, l.partType?.toLowerCase()].filter(Boolean).length ? ` · ${[l.vehicle, l.partType?.toLowerCase()].filter(Boolean).join(" ")}` : ""} · {l.assignee ? `With ${l.assignee}` : "Unassigned"}</div>
                  </div>
                  <span className="tnum inline-flex h-[22px] flex-none items-center gap-1 rounded-full bg-danger-tint px-2 text-[12px] font-semibold text-danger"><Icon name="clock" size={12} strokeWidth={2} />{late(l.replyDueAt!)}</span>
                  <Link href={`/leads?id=${l.id}`} className={`${btn.secondary} h-[30px] flex-none px-2.5 text-[12px]`}>Assign</Link>
                </li>
              ))}
              {!stats.pastLimit.length && <li className="px-3 py-5 text-center text-[13px] text-muted">Nothing past the limit.</li>}
            </ul>
          </section>

          <section className={`${cardCls} overflow-hidden`}>
            <h2 className="px-5 pt-[18px] pb-2 text-[15px] font-bold">Source health</h2>
            <ul className="px-2 pb-2">
              {stats.sources.map((s) => {
                const h = health(s);
                return (
                  <li key={s.id} className="flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-[13px]">
                    <SiteBadge short={s.short} name={s.name} size={24} />
                    <span className="min-w-0 flex-1 truncate">{s.name} · {h.text}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[12px] font-semibold ${h.ok === null ? "bg-hover text-muted" : h.ok ? "bg-success-tint text-success" : "bg-danger-tint text-danger"}`}>{h.ok === null ? "Waiting" : h.ok ? "Healthy" : "Check"}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
