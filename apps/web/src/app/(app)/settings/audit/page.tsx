import { redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { can, getDb, schema } from "@connect/db";
import { btn, card, fieldBase } from "@/components/ui";
import { AUDIT_GROUPS, auditEntries, parseAuditFilter } from "@/lib/audit";
import { requireOrg } from "@/lib/session";
import { getTimePrefs } from "@/lib/time-prefs";
import { getUserTz } from "../user-tz";
import { fmtDateTime, type Clock } from "@/lib/time-format";

export const dynamic = "force-dynamic";

const when = (d: Date, clock: Clock, tz: string) => fmtDateTime(d, clock, { day: "numeric", month: "short" }, tz);

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { org, role, user } = await requireOrg();
  const { clock } = await getTimePrefs(user.id);
  const tz = await getUserTz(user.id);
  if (!can(role, "security.manage")) redirect("/settings/profile");
  const f = parseAuditFilter(await searchParams);
  const [rows, people] = await Promise.all([
    auditEntries(org.id, f),
    getDb()
      .select({ id: schema.users.id, name: schema.users.name, email: schema.users.email })
      .from(schema.members)
      .innerJoin(schema.users, eq(schema.users.id, schema.members.userId))
      .where(eq(schema.members.organizationId, org.id))
      .orderBy(asc(schema.users.name)),
  ]);
  const qs = new URLSearchParams({ ...(f.actor ? { who: f.actor } : {}), ...(f.group ? { what: f.group } : {}), days: String(f.days) }).toString();
  const sel = `${fieldBase} h-9 text-[13px]`;
  const td = "px-4 py-2.5 border-t border-border";

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-[22px] leading-7 font-bold">Audit log</h1>
        <p className="text-[13px] text-text2">Every admin and security action in {org.name}. Entries can’t be edited or deleted.</p>
      </div>
      <section className={`${card} overflow-hidden`}>
        <form className="flex flex-wrap items-center gap-2 p-3" method="get">
          <select name="who" defaultValue={f.actor ?? ""} aria-label="Who" className={sel}>
            <option value="">Anyone</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name || p.email}</option>)}
          </select>
          <select name="what" defaultValue={f.group ?? ""} aria-label="Action type" className={sel}>
            <option value="">Any action</option>
            {AUDIT_GROUPS.map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}
          </select>
          <select name="days" defaultValue={String(f.days)} aria-label="When" className={sel}>
            <option value="1">Last 24 hours</option>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
            <option value="365">Last year</option>
          </select>
          <button type="submit" className={`${btn.secondary} h-9 px-3 text-[13px]`}>Filter</button>
          <a href={`/settings/audit/export?${qs}`} className={`${btn.secondary} ml-auto h-9 px-3 text-[13px]`}>Export CSV</a>
        </form>
        <div className="overflow-x-auto">
          <table className="w-full text-[14px]">
            <thead><tr className="text-left text-[12px] text-muted"><th className="px-4 py-2">Who</th><th className="px-4 py-2">Action</th><th className="px-4 py-2">Target</th><th className="px-4 py-2">IP address</th><th className="px-4 py-2">When</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className={td}>{r.actorName || r.actorEmail || "System"}</td>
                  <td className={td}>{r.label}<div className="font-mono text-[11px] text-muted">{r.action}</div></td>
                  <td className={`${td} text-text2`}>{r.target}</td>
                  <td className={`${td} font-mono text-[13px] text-text2`}>{r.ip ?? "—"}</td>
                  <td className={`${td} whitespace-nowrap text-text2 tnum`}>{when(r.at, clock, tz)}</td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td className={`${td} text-muted`} colSpan={5}>Nothing for these filters.</td></tr>}
            </tbody>
          </table>
        </div>
        {rows.length === 200 && <p className="border-t border-border px-4 py-2 text-[12px] text-text2">Showing the latest 200 — narrow the filters or export the CSV (up to 10,000 rows).</p>}
      </section>
    </div>
  );
}
