import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@connect/db";
import { PLANS } from "@connect/db/billing";
import { ORG_TEMPLATES } from "@connect/db/org-templates";
import { platformOrgDetail, platformOrgs } from "@connect/db/platform";
import { requirePlatformAdmin } from "@/lib/platform";
import { eq } from "drizzle-orm";
import { schema } from "@connect/db";
import { OrgDomains } from "./domains";
import { DeleteOrg } from "./delete-org";

export const dynamic = "force-dynamic";

/** One company: who's in it, which channels and projects exist (names and counts only), weekly activity. */
export default async function PlatformOrgPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePlatformAdmin();
  const { id } = await params;
  const db = getDb();
  const org = (await platformOrgs(db)).find((o) => o.id === decodeURIComponent(id));
  if (!org) notFound();
  const d = await platformOrgDetail(db, org.id);
  const domains = (await db.select({ domain: schema.organizationDomains.domain }).from(schema.organizationDomains).where(eq(schema.organizationDomains.organizationId, org.id))).map((r) => r.domain).sort();
  const card = "rounded-2xl border border-border bg-surface p-4";
  const max = Math.max(1, ...d.weekly.map((w) => w.messages));
  const tpl = org.template && org.template in ORG_TEMPLATES ? ORG_TEMPLATES[org.template as keyof typeof ORG_TEMPLATES].label : org.template;
  return (
    <div className="flex flex-col gap-4">
      <Link href="/platform" className="text-[13px] font-semibold text-brand-text hover:underline">← All companies</Link>
      <div>
        <h1 className="text-[24px] leading-[30px] font-bold">{org.name}</h1>
        <p className="mt-0.5 text-[13px] text-text2">
          {org.slug} · joined {org.createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })} · owner {org.ownerEmail ?? "—"} · {PLANS.find((p) => p.key === org.plan)?.name ?? org.plan}{org.exempt ? " (exempt)" : ""}
        </p>
        <p className="mt-1 text-[13px] text-text2">Set up as: <strong className="text-text">{[tpl, org.industry, org.teamSize ? `${org.teamSize} people` : null].filter(Boolean).join(" · ") || "not recorded"}</strong> · Features on: {org.features.length ? org.features.join(", ") : "defaults"}</p>
      </div>

      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {([["People", org.members], ["Active this week", org.active7d], ["Messages (30 days)", org.messages30d], ["Tasks (30 days)", org.tasks30d]] as const).map(([k, v]) => (
          <div key={k} className={card}><dt className="text-[12px] font-semibold text-text2">{k}</dt><dd className="tnum mt-1 text-[24px] font-bold">{v.toLocaleString("en-IN")}</dd></div>
        ))}
      </dl>

      <section className={card}>
        <h2 className="mb-2 text-[14px] font-bold">Messages per week (12 weeks)</h2>
        <div className="flex h-[90px] items-end gap-1.5" role="img" aria-label={`Messages per week: ${d.weekly.map((w) => w.messages).join(", ")}`}>
          {d.weekly.map((w) => (
            <span key={w.week} title={`Week of ${w.week}: ${w.messages} messages, ${w.active} people posted`} className="flex-1 rounded-t-[4px] bg-brand/80" style={{ height: `${Math.max(w.messages ? 5 : 2, (w.messages / max) * 100)}%`, opacity: w.messages ? 1 : 0.35 }} />
          ))}
        </div>
        <div className="mt-1 flex justify-between text-[11px] text-muted"><span>{d.weekly[0]?.week}</span><span>this week</span></div>
      </section>

      <div className="grid gap-3 md:grid-cols-3">
        <section className={card}>
          <h2 className="mb-2 text-[14px] font-bold">Roles</h2>
          <ul className="flex flex-col gap-1 text-[13px]">{d.roles.map((r) => <li key={r.role} className="flex justify-between capitalize"><span>{r.role}</span><span className="tnum font-semibold">{r.n}</span></li>)}</ul>
        </section>
        <section className={card}>
          <h2 className="mb-2 text-[14px] font-bold">Channels <span className="font-normal text-text2">· messages in 30 days</span></h2>
          <ul className="flex max-h-[300px] flex-col gap-1 overflow-y-auto text-[13px]">
            {d.channels.map((c) => <li key={c.name} className="flex justify-between gap-2"><span className="truncate">{c.private ? "" : "#"}{c.name} <span className="text-text2">· {c.private ? "private · " : ""}{c.members} people</span></span><span className="tnum font-semibold">{c.messages30d}</span></li>)}
            {!d.channels.length && <li className="text-text2">No channels yet.</li>}
          </ul>
        </section>
        <section className={card}>
          <h2 className="mb-2 text-[14px] font-bold">Projects <span className="font-normal text-text2">· done / tasks</span></h2>
          <ul className="flex max-h-[300px] flex-col gap-1 overflow-y-auto text-[13px]">
            {d.projects.map((p) => <li key={p.name} className="flex justify-between gap-2"><span className="truncate">{p.name}</span><span className="tnum font-semibold">{p.done} / {p.tasks}</span></li>)}
            {!d.projects.length && <li className="text-text2">No projects yet.</li>}
          </ul>
        </section>
      </div>

      <section className={card}>
        <h2 className="text-[14px] font-bold">Company email domains</h2>
        <p className="mb-3 text-[12px] text-text2">Anyone who signs in with an email at these domains joins {org.name} as a Member (admins can change their role later). Only you can add them here, because single sign-on trusts these domains too. Free email providers (Gmail, Outlook…) are refused.</p>
        <OrgDomains orgId={org.id} domains={domains} />
      </section>

      <section className={card}>
        <h2 className="mb-2 text-[14px] font-bold">Recent admin changes</h2>
        <ul className="flex flex-col gap-1 text-[13px]">
          {d.events.map((e, i) => <li key={i} className="flex justify-between gap-3"><span className="font-mono text-[12px]">{e.action}</span><span className="text-text2">{e.at.toLocaleString("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} IST</span></li>)}
        </ul>
      </section>
      <section className={card}>
        <h2 className="mb-1 text-[14px] font-bold text-danger">Delete organisation</h2>
        <p className="mb-3 text-[12px] text-text2">For test or abandoned organisations. Not possible for organisations you're in.</p>
        <DeleteOrg orgId={org.id} slug={org.slug} name={org.name} members={org.members} />
      </section>
    </div>
  );
}
