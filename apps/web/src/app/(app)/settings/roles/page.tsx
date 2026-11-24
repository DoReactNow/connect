import Link from "next/link";
import { redirect } from "next/navigation";
import { and, eq, isNull, sql } from "drizzle-orm";
import { can, getDb, PERMISSIONS, ROLE_DESCRIPTIONS, ROLE_LABELS, ROLES, schema } from "@connect/db";
import { card } from "@/components/ui";
import { requireOrg } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * Roles & permissions — read-only. The matrix is generated from PERMISSIONS in packages/db/src/roles.ts, which
 * describes the checks in the server code. Per-org custom toggles would need every check to read a table first;
 * that's left for later (see docs/PHASE6.md).
 */
export default async function RolesPage() {
  const { org, role } = await requireOrg();
  if (!can(role, "org.settings")) redirect("/settings/profile");
  const counts = await getDb()
    .select({ role: schema.members.role, n: sql<number>`count(*)::int` })
    .from(schema.members)
    .where(and(eq(schema.members.organizationId, org.id), isNull(schema.members.deactivatedAt)))
    .groupBy(schema.members.role);
  const n = (r: string) => counts.find((c) => c.role === r)?.n ?? 0;
  const groups = [...new Set(PERMISSIONS.map((p) => p.group))];
  const th = "px-3 py-2 text-center text-[12px] font-semibold text-muted";

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-[22px] leading-7 font-bold">Roles &amp; permissions</h1>
        <p className="text-[13px] text-text2">What each role can do in {org.name}. Change someone’s role in <Link href="/settings/members" className="font-semibold text-brand-text">Members</Link>.</p>
      </div>

      <section className="grid gap-2 sm:grid-cols-5">
        {ROLES.map((r) => (
          <div key={r} className={`${card} p-3`}>
            <div className="flex items-baseline justify-between"><span className="font-bold">{ROLE_LABELS[r]}</span><span className="tnum text-[13px] text-text2">{n(r)}</span></div>
            <p className="mt-1 text-[12px] text-text2">{ROLE_DESCRIPTIONS[r]}</p>
          </div>
        ))}
      </section>

      <section className={`${card} overflow-hidden`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pt-4 pb-2">
          <h2 className="text-[18px] font-bold">Permission matrix</h2>
          <span className="text-[12px] text-muted">Fixed for now · some rows depend on a setting (see notes)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[14px]">
            <thead>
              <tr>
                <th className="px-4 py-2 text-left text-[12px] font-semibold text-muted">Permission</th>
                {ROLES.map((r) => <th key={r} className={th}>{ROLE_LABELS[r]}</th>)}
              </tr>
            </thead>
            {groups.map((g) => (
              <tbody key={g}>
                <tr><td colSpan={ROLES.length + 1} className="border-t border-border bg-well px-4 py-1.5 text-[12px] font-semibold text-text2">{g}</td></tr>
                {PERMISSIONS.filter((p) => p.group === g).map((p) => (
                  <tr key={p.key}>
                    <td className="border-t border-border px-4 py-2.5">
                      <div>{p.label}</div>
                      {"note" in p && p.note && <div className="text-[12px] text-text2">{p.note}</div>}
                    </td>
                    {ROLES.map((r) => {
                      const yes = (p.roles as readonly string[]).includes(r);
                      return (
                        <td key={r} className="border-t border-border px-3 py-2.5 text-center">
                          <span aria-label={yes ? "Allowed" : "Not allowed"} className={yes ? "font-bold text-success" : "text-muted"}>{yes ? "✓" : "—"}</span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      </section>
      <p className="text-[12px] text-text2">Who can create channels can be limited to admins in <Link href="/settings/chat" className="font-semibold text-brand-text">Settings → Chat</Link>. Custom roles and per-organisation toggles are planned for later.</p>
    </div>
  );
}
