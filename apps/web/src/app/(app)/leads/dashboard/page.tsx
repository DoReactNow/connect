import Link from "next/link";
import { redirect } from "next/navigation";
import { withOrg } from "@connect/db";
import { getLeadSettings } from "@connect/db/leads";
import { card } from "@/components/ui";
import { fmtTime, requireLeads } from "@/lib/leads";
import { fmtDuration, leadStats, RANGES, type Range } from "@/lib/lead-stats";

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

export default async function LeadDashboard({ searchParams }: { searchParams: Promise<{ range?: string; source?: string }> }) {
  const sp = await searchParams;
  const { org, canManage } = await requireLeads();
  if (!canManage) redirect("/leads");
  const range = (sp.range && sp.range in RANGES ? sp.range : "shift") as Range;
  const stats = await withOrg(org.id, async (tx) => leadStats(tx, range, await getLeadSettings(tx, org.id), sp.source));
  const t = stats.totals;
  const pill = (on: boolean) => `rounded-md px-3 py-1.5 text-[13px] font-semibold ${on ? "bg-tint text-brand-text" : "text-text2 hover:bg-hover"}`;
  const th = "px-3 py-2 text-left text-[12px] font-semibold text-muted";
  const td = "border-t border-border px-3 py-2 tnum";
  const exportHref = `/leads/export?range=${range}${sp.source ? `&source=${sp.source}` : ""}`;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-1">
        {(Object.keys(RANGES) as Range[]).map((r) => (
          <Link key={r} href={`/leads/dashboard?range=${r}${sp.source ? `&source=${sp.source}` : ""}`} className={pill(range === r)}>{RANGES[r]}</Link>
        ))}
        <span className="ml-2 text-[12px] text-muted">{fmtTime(stats.window.start, TZ, true)} – {fmtTime(range === "shift" ? stats.window.end : new Date(), TZ, true)} IST</span>
        {canManage && <a href={exportHref} className="ml-auto rounded-md px-3 py-1.5 text-[13px] font-semibold text-brand-text shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover">Export CSV</a>}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <Link href={`/leads/dashboard?range=${range}`} className={pill(!sp.source)}>All websites</Link>
        {stats.sources.map((s) => <Link key={s.id} href={`/leads/dashboard?range=${range}&source=${s.id}`} className={pill(sp.source === s.id)}>{s.name}</Link>)}
      </div>

      <dl className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {[
          ["New leads", String(t.total), stats.bySource.map((b) => `${b.total} ${b.short}`).join(" · ")],
          ["Unanswered past limit", String(stats.pastLimit.length), stats.pastLimit.length ? "Needs action now" : "All clear"],
          ["Median first reply", fmtDuration(t.median), "timed leads"],
          ["Quoted", String(t.quoted), t.total ? `${Math.round((t.quoted / t.total) * 100)}% of leads` : ""],
          ["Won", String(t.won), t.total ? `Lead to sale ${Math.round((t.won / t.total) * 100)}%` : ""],
        ].map(([k, v, sub], i) => (
          <div key={k} className={`${card} p-4`}>
            <dt className="text-[12px] font-semibold text-muted">{k}</dt>
            <dd className={`text-[26px] leading-8 font-bold tnum ${i === 1 && stats.pastLimit.length ? "text-danger" : ""}`}>{v}</dd>
            <dd className="text-[12px] text-text2">{sub}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className={`${card} overflow-hidden`}>
          <h2 className="px-4 pt-4 pb-2 text-[16px] font-bold">By website</h2>
          <table className="w-full text-[14px]">
            <thead><tr><th className={th}>Website</th><th className={th}>Leads</th><th className={th}>Answered</th><th className={th}>Past limit</th><th className={th}>Median reply</th></tr></thead>
            <tbody>
              {stats.bySource.map((b) => (
                <tr key={b.sourceId}><td className={td}>{b.name}</td><td className={td}>{b.total}</td><td className={td}>{b.answered}</td><td className={`${td} ${b.late ? "text-danger" : ""}`}>{b.late}</td><td className={td}>{fmtDuration(b.median)}</td></tr>
              ))}
              {!stats.bySource.length && <tr><td className={`${td} text-muted`} colSpan={5}>No leads in this period.</td></tr>}
            </tbody>
          </table>
        </section>

        <section className={`${card} overflow-hidden`}>
          <h2 className="px-4 pt-4 pb-2 text-[16px] font-bold">By salesperson</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-[14px]">
              <thead><tr><th className={th}>Person</th><th className={th}>Assigned</th><th className={th}>Median reply</th><th className={th}>Missed limit</th><th className={th}>Quoted</th><th className={th}>Won</th></tr></thead>
              <tbody>
                {stats.byPerson.map((p) => (
                  <tr key={p.userId ?? "none"}><td className={td}>{p.userId ? p.name : <span className="text-warning">Unassigned</span>}</td><td className={td}>{p.assigned}</td><td className={td}>{fmtDuration(p.median)}</td><td className={`${td} ${p.missed ? "text-danger" : ""}`}>{p.missed}</td><td className={td}>{p.quoted}</td><td className={td}>{p.won}</td></tr>
                ))}
                {!stats.byPerson.length && <tr><td className={`${td} text-muted`} colSpan={6}>No leads in this period.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <section className={`${card} overflow-hidden`}>
          <h2 className="px-4 pt-4 pb-2 text-[16px] font-bold">Past the time limit <span className="text-danger tnum">{stats.pastLimit.length}</span></h2>
          <ul>
            {stats.pastLimit.map((l) => (
              <li key={l.id} className="flex items-center gap-3 border-t border-border px-4 py-2.5 text-[14px]">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-well text-[11px] font-bold">{l.short}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{l.name || "Customer"} · {[l.vehicle, l.partType?.toLowerCase()].filter(Boolean).join(" ")}</div>
                  <div className="text-[12px] text-text2">{l.assignee ? `With ${l.assignee}` : "Unassigned"} · overdue {Math.round((Date.now() - l.replyDueAt!.getTime()) / 60000)}m</div>
                </div>
                <Link href={`/leads?id=${l.id}`} className="text-[13px] font-semibold text-brand-text">Open</Link>
              </li>
            ))}
            {!stats.pastLimit.length && <li className="border-t border-border px-4 py-6 text-center text-[13px] text-muted">Nothing past the limit.</li>}
          </ul>
        </section>

        <section className={`${card} overflow-hidden`}>
          <h2 className="px-4 pt-4 pb-2 text-[16px] font-bold">Source health</h2>
          <ul>
            {stats.sources.map((s) => {
              const h = health(s);
              return (
                <li key={s.id} className="flex items-center gap-3 border-t border-border px-4 py-2.5 text-[14px]">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-well text-[11px] font-bold">{s.short}</span>
                  <span className="flex-1">{s.name}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[12px] font-semibold ${h.ok === null ? "bg-well text-muted" : h.ok ? "bg-success-tint text-success" : "bg-danger-tint text-danger"}`}>{h.text}</span>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
