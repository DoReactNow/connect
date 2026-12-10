import Link from "next/link";
import { getDb } from "@connect/db";
import { PLANS } from "@connect/db/billing";
import { ORG_TEMPLATES } from "@connect/db/org-templates";
import { platformDaily, platformOrgs, platformOverview, type PlatformOrg } from "@connect/db/platform";
import { requirePlatformAdmin } from "@/lib/platform";

export const dynamic = "force-dynamic";

const HEALTH: Record<PlatformOrg["health"], { label: string; cls: string }> = {
  new: { label: "New", cls: "bg-info-tint text-info" },
  healthy: { label: "Active", cls: "bg-success-tint text-success" },
  quiet: { label: "Quiet", cls: "bg-warn-tint text-warning" },
  at_risk: { label: "At risk", cls: "bg-danger-tint text-danger" },
};
const fmtN = (n: number) => n.toLocaleString("en-IN");
const ago = (d: Date | null) => {
  if (!d) return "never";
  const m = Math.round((Date.now() - d.getTime()) / 60000);
  return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};
const day = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

/** Small bar strip (30 days). Bars use the brand token; the last bar is today. */
function Bars({ data, label }: { data: { day: string; v: number }[]; label: string }) {
  const max = Math.max(1, ...data.map((d) => d.v));
  return (
    <div>
      <div className="flex h-[72px] items-end gap-[3px]" role="img" aria-label={`${label}, last ${data.length} days: ${data.map((d) => d.v).join(", ")}`}>
        {data.map((d) => (
          <span key={d.day} title={`${d.day}: ${d.v}`} className="min-w-0 flex-1 rounded-t-[3px] bg-brand/80 hover:bg-brand" style={{ height: `${Math.max(d.v ? 6 : 2, (d.v / max) * 100)}%`, opacity: d.v ? 1 : 0.35 }} />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-muted"><span>{data[0]?.day.slice(5)}</span><span>today</span></div>
    </div>
  );
}

export default async function PlatformPage({ searchParams }: { searchParams: Promise<{ q?: string; health?: string; plan?: string; sort?: string }> }) {
  await requirePlatformAdmin();
  const sp = await searchParams;
  const db = getDb();
  const [o, daily, all] = await Promise.all([platformOverview(db), platformDaily(db, 30), platformOrgs(db)]);
  const q = (sp.q ?? "").trim().toLowerCase();
  let orgs = all.filter((x) => (!q || `${x.name} ${x.slug} ${x.ownerEmail ?? ""} ${x.industry ?? ""}`.toLowerCase().includes(q)) && (!sp.health || x.health === sp.health) && (!sp.plan || x.plan === sp.plan));
  const sorters: Record<string, (a: PlatformOrg, b: PlatformOrg) => number> = {
    new: (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    people: (a, b) => b.members - a.members,
    active: (a, b) => b.active7d - a.active7d,
    messages: (a, b) => b.messages30d - a.messages30d,
    last: (a, b) => (b.lastActive?.getTime() ?? 0) - (a.lastActive?.getTime() ?? 0),
  };
  const sort = sp.sort && sp.sort in sorters ? sp.sort : "new";
  orgs = [...orgs].sort(sorters[sort]);
  const msgTrend = o.messagesPrev7d ? Math.round(((o.messages7d - o.messagesPrev7d) / o.messagesPrev7d) * 100) : null;
  const byTemplate = Object.entries(all.reduce<Record<string, number>>((m, x) => ((m[x.template ?? "unknown"] = (m[x.template ?? "unknown"] ?? 0) + 1), m), {})).sort((a, b) => b[1] - a[1]);
  const byPlan = PLANS.map((p) => ({ name: p.name, n: all.filter((x) => x.plan === p.key).length })).filter((p) => p.n);
  const byHealth = (Object.keys(HEALTH) as PlatformOrg["health"][]).map((h) => ({ h, n: all.filter((x) => x.health === h).length }));
  const card = "rounded-2xl border border-border bg-surface p-4";
  const qs = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ q: sp.q, health: sp.health, plan: sp.plan, sort: sp.sort, ...patch })) if (v) p.set(k, v);
    return `/platform${p.size ? `?${p}` : ""}`;
  };

  const kpis: [string, string, string][] = [
    ["Companies", fmtN(o.orgs), `+${o.orgs7d} this week · +${o.orgs30d} in 30 days`],
    ["People", fmtN(o.people), `+${o.users7d} new accounts this week`],
    ["Active today", fmtN(o.dau), `${fmtN(o.wau)} this week · ${fmtN(o.mau)} this month`],
    ["Messages (7 days)", fmtN(o.messages7d), msgTrend == null ? "—" : `${msgTrend >= 0 ? "+" : ""}${msgTrend}% vs the week before`],
    ["Tasks (7 days)", fmtN(o.tasks7d), `${fmtN(o.channels)} channels in use`],
    ["Leads (7 days)", fmtN(o.leads7d), "from website forms and the API"],
  ];

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-[24px] leading-[30px] font-bold">How JD Connect is doing</h1>
        <p className="mt-0.5 text-[13px] text-text2">Every company on JD Connect. Counts and names only — message text, files and lead details are never shown here.</p>
      </div>

      <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {kpis.map(([k, v, sub]) => (
          <div key={k} className={card}>
            <dt className="text-[12px] font-semibold text-text2">{k}</dt>
            <dd className="tnum my-1 text-[26px] leading-8 font-bold">{v}</dd>
            <dd className="text-[12px] text-text2">{sub}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-3 lg:grid-cols-3">
        <section className={card}>
          <h2 className="mb-2 text-[14px] font-bold">Messages per day</h2>
          <Bars label="Messages per day" data={daily.map((d) => ({ day: d.day, v: d.messages }))} />
        </section>
        <section className={card}>
          <h2 className="mb-2 text-[14px] font-bold">People who posted, per day</h2>
          <Bars label="People who posted per day" data={daily.map((d) => ({ day: d.day, v: d.active }))} />
        </section>
        <section className={card}>
          <h2 className="mb-2 text-[14px] font-bold">New sign-ups per day</h2>
          <Bars label="New accounts per day" data={daily.map((d) => ({ day: d.day, v: d.users }))} />
          <p className="mt-2 text-[12px] text-text2">New companies in 30 days: <strong className="tnum text-text">{daily.reduce((n, d) => n + d.orgs, 0)}</strong></p>
        </section>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <section className={card}>
          <h2 className="mb-2 text-[14px] font-bold">What they set up (starting template)</h2>
          <ul className="flex flex-col gap-1.5 text-[13px]">
            {byTemplate.map(([k, n]) => (
              <li key={k} className="flex items-center gap-2">
                <span className="w-[110px] truncate">{k in ORG_TEMPLATES ? ORG_TEMPLATES[k as keyof typeof ORG_TEMPLATES].label : k === "unknown" ? "Not recorded" : k}</span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-hover"><span className="block h-full rounded-full bg-brand" style={{ width: `${(n / Math.max(1, all.length)) * 100}%` }} /></span>
                <span className="tnum w-8 text-right text-text2">{n}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className={card}>
          <h2 className="mb-2 text-[14px] font-bold">Plans</h2>
          <ul className="flex flex-col gap-1.5 text-[13px]">
            {byPlan.map((p) => <li key={p.name} className="flex justify-between"><span>{p.name}</span><span className="tnum font-semibold">{p.n}</span></li>)}
          </ul>
          <h2 className="mt-4 mb-2 text-[14px] font-bold">Apps in use (last 30 days)</h2>
          <ul className="flex flex-col gap-1.5 text-[13px]">
            {([["iPhone", o.devices.ios], ["Android", o.devices.android], ["Desktop app (signed in now)", o.devices.desktop], ["Browser (signed in now)", o.devices.web]] as const).map(([k, n]) => (
              <li key={k} className="flex justify-between"><span>{k}</span><span className="tnum font-semibold">{fmtN(n)}</span></li>
            ))}
          </ul>
        </section>
        <section className={card}>
          <h2 className="mb-2 text-[14px] font-bold">Company health</h2>
          <ul className="flex flex-col gap-1.5 text-[13px]">
            {byHealth.map(({ h, n }) => (
              <li key={h} className="flex items-center justify-between">
                <Link href={qs({ health: sp.health === h ? undefined : h })} className={`inline-flex h-6 items-center rounded-full px-2 text-[12px] font-semibold ${HEALTH[h].cls}`}>{HEALTH[h].label}</Link>
                <span className="tnum font-semibold">{n}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[12px] text-text2">Active = 30%+ of people used JD Connect this week. Quiet = fewer. At risk = nobody for 14+ days. New = under a week old.</p>
        </section>
      </div>

      <section className="rounded-2xl border border-border bg-surface">
        <div className="flex flex-wrap items-center gap-2 border-b border-border p-4">
          <h2 className="mr-auto text-[16px] font-bold">Companies <span className="tnum text-[13px] font-semibold text-text2">{orgs.length}{orgs.length !== all.length ? ` of ${all.length}` : ""}</span></h2>
          <form action="/platform" className="flex flex-wrap gap-2">
            {sp.health && <input type="hidden" name="health" value={sp.health} />}
            <label className="sr-only" htmlFor="pq">Search companies</label>
            <input id="pq" name="q" defaultValue={sp.q} placeholder="Search name, owner, industry" className="h-9 w-[220px] rounded-[10px] border border-border bg-well px-3 text-[13px] outline-none focus:border-brand" />
            <label className="sr-only" htmlFor="pplan">Plan</label>
            <select id="pplan" name="plan" defaultValue={sp.plan ?? ""} className="h-9 rounded-[10px] border border-border2 bg-surface px-2 text-[13px]">
              <option value="">All plans</option>
              {PLANS.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
            </select>
            <label className="sr-only" htmlFor="psort">Sort</label>
            <select id="psort" name="sort" defaultValue={sort} className="h-9 rounded-[10px] border border-border2 bg-surface px-2 text-[13px]">
              <option value="new">Newest first</option><option value="people">Most people</option><option value="active">Most active this week</option><option value="messages">Most messages</option><option value="last">Last active</option>
            </select>
            <button className="h-9 rounded-[10px] bg-brand px-3 text-[13px] font-semibold text-on-brand">Apply</button>
          </form>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] border-collapse text-[13px]">
            <thead>
              <tr className="text-left text-[12px] text-text2">
                {["Company", "Set up as", "Plan", "People", "Active 7d", "Messages 30d", "Channels · projects", "Tasks · leads 30d", "Last active", "Health"].map((h) => <th key={h} className="border-b border-border px-3 py-2 font-semibold">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {orgs.slice(0, 300).map((x) => (
                <tr key={x.id} className="hover:bg-hover">
                  <td className="border-b border-border px-3 py-2">
                    <Link href={`/platform/${encodeURIComponent(x.id)}`} className="font-semibold text-brand-text hover:underline">{x.name}</Link>
                    <div className="text-[12px] text-text2">{x.ownerEmail ?? "no owner"} · joined {day(x.createdAt)}</div>
                  </td>
                  <td className="border-b border-border px-3 py-2 text-text2">{[x.template && x.template in ORG_TEMPLATES ? ORG_TEMPLATES[x.template as keyof typeof ORG_TEMPLATES].label : x.template, x.industry, x.teamSize ? `${x.teamSize} people` : null].filter(Boolean).join(" · ") || "—"}</td>
                  <td className="border-b border-border px-3 py-2">{PLANS.find((p) => p.key === x.plan)?.name ?? x.plan}{x.exempt ? <span className="text-text2"> · exempt</span> : null}</td>
                  <td className="tnum border-b border-border px-3 py-2">{x.members}{x.invitesPending ? <span className="text-text2"> +{x.invitesPending} invited</span> : null}</td>
                  <td className="tnum border-b border-border px-3 py-2">{x.active7d}</td>
                  <td className="tnum border-b border-border px-3 py-2">{fmtN(x.messages30d)}</td>
                  <td className="tnum border-b border-border px-3 py-2">{x.channels} · {x.projects}</td>
                  <td className="tnum border-b border-border px-3 py-2">{x.tasks30d} · {x.features.includes("leads") ? x.leads30d : "—"}</td>
                  <td className="border-b border-border px-3 py-2 text-text2">{ago(x.lastActive)}</td>
                  <td className="border-b border-border px-3 py-2"><span className={`inline-flex h-6 items-center rounded-full px-2 text-[12px] font-semibold ${HEALTH[x.health].cls}`}>{HEALTH[x.health].label}</span></td>
                </tr>
              ))}
              {!orgs.length && <tr><td colSpan={10} className="px-3 py-8 text-center text-text2">No companies match.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
