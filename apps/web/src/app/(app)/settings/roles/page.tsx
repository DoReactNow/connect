import Link from "next/link";
import { redirect } from "next/navigation";
import { and, eq, isNull, sql } from "drizzle-orm";
import { can, getDb, isAdminRole, PERMISSIONS, ROLE_DESCRIPTIONS, ROLE_LABELS, ROLES, schema, type Role } from "@connect/db";
import { BUILTIN_PERMISSIONS, listCustomRoles, PERMISSION_INFO, PERMISSION_KEYS } from "@connect/db/people";
import { Icon } from "@/components/icons";
import { PageHead, Section } from "@/components/settings-ui";
import { CustomRoles } from "./roles-admin";
import { card } from "@/components/ui";
import { requireOrg } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * Roles & permissions. Top: named permissions (packages/db/src/people/permission-list.ts) for the built-in roles and
 * the organisation's custom roles (R2-5), which owners and admins create and edit here. Bottom: the fixed rules
 * (PERMISSIONS in packages/db/src/roles.ts), read-only.
 */
export default async function RolesPage({ searchParams }: { searchParams: Promise<{ role?: string }> }) {
  const sp = await searchParams;
  const { org, role } = await requireOrg();
  if (!can(role, "org.settings")) redirect("/settings/profile");
  const counts = await getDb()
    .select({ role: schema.members.role, n: sql<number>`count(*)::int` })
    .from(schema.members)
    .where(and(eq(schema.members.organizationId, org.id), isNull(schema.members.deactivatedAt)))
    .groupBy(schema.members.role);
  const n = (r: string) => counts.find((c) => c.role === r)?.n ?? 0;
  const groups = [...new Set(PERMISSIONS.map((p) => p.group))];
  const custom = await listCustomRoles(org.id);
  const permGroups = [...new Set(PERMISSION_KEYS.map((k) => PERMISSION_INFO[k].group))];
  const cols = [...ROLES.map((r) => ({ key: r, label: ROLE_LABELS[r], perms: new Set<string>(BUILTIN_PERMISSIONS[r]), custom: false })), ...custom.map((c) => ({ key: c.id, label: c.name, perms: new Set<string>(c.permissions), custom: true }))];
  const pick: Role = (ROLES as readonly string[]).includes(sp.role ?? "") ? (sp.role as Role) : "manager";
  const hl = (r: string) => (r === pick ? "bg-tint" : "");
  const th = "px-2 py-2.5 text-center text-[12px] font-bold border-b border-border";
  const td = "border-b border-border px-2 py-2 text-center";
  const Box = ({ yes, locked, label }: { yes: boolean; locked: boolean; label: string }) =>
    yes ? (
      <span role="img" aria-label={`${label}: allowed`} className={`inline-flex h-[22px] w-[22px] items-center justify-center rounded-md text-on-brand ${locked ? "bg-border2" : "bg-brand"}`}><Icon name="check" size={14} strokeWidth={3} /></span>
    ) : (
      <span role="img" aria-label={`${label}: not allowed`} className="inline-block h-[22px] w-[22px] rounded-md shadow-[inset_0_0_0_1.5px_var(--c-border2)]" />
    );

  return (
    <div className="flex flex-col gap-4">
      <PageHead title="Roles & permissions" subtitle={<>Control what each role can do across {org.name}. Change someone’s role in <Link href="/settings/members" className="font-semibold text-brand-text">Members</Link>.</>} />

      <Section title="Permissions by role" desc="Built-in roles, then your own roles. Owners and admins can always do everything.">
        <div className="-mx-[22px] mt-2 overflow-x-auto">
          <table className="w-full border-collapse text-[13px]">
            <thead>
              <tr>
                <th scope="col" className="border-b border-border px-[22px] py-2.5 text-left text-[12px] font-bold text-text2">Permission</th>
                {cols.map((c) => <th key={c.key} scope="col" className={`${th} text-text2 ${c.custom ? "text-brand-text" : ""}`}>{c.label}</th>)}
              </tr>
            </thead>
            {permGroups.map((g) => (
              <tbody key={g}>
                <tr><td colSpan={cols.length + 1} className="border-b border-border bg-well px-[22px] py-1.5 text-[12px] font-semibold text-text2">{g}</td></tr>
                {PERMISSION_KEYS.filter((k) => PERMISSION_INFO[k].group === g).map((k) => (
                  <tr key={k}>
                    <th scope="row" className="border-b border-border px-[22px] py-2.5 text-left font-medium">{PERMISSION_INFO[k].label}<div className="text-[12px] font-normal text-text2">{PERMISSION_INFO[k].desc}</div></th>
                    {cols.map((c) => <td key={c.key} className={td}><Box yes={c.perms.has(k)} locked={c.key === "owner" || c.key === "admin"} label={`${c.label} · ${PERMISSION_INFO[k].label}`} /></td>)}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      </Section>

      <Section id="custom" title="Custom roles" desc="Start from Member, Manager or Guest and switch permissions on or off. Give a custom role to someone in Members.">
        <CustomRoles roles={custom.map((c) => ({ id: c.id, name: c.name, description: c.description, baseRole: c.baseRole, permissions: c.permissions, members: c.members }))} canEdit={isAdminRole(role)} />
      </Section>

      <h2 className="mt-2 text-[16px] font-bold">Fixed rules</h2>
      <div className="flex flex-col items-start gap-4 lg:flex-row">
        <section className={`${card} w-full rounded-2xl p-3.5 lg:w-[280px] lg:flex-none`}>
          <h2 className="mb-2.5 px-1 text-[16px] font-bold">Roles</h2>
          <ul className="flex flex-col gap-0.5">
            {ROLES.map((r) => (
              <li key={r}>
                <Link href={`/settings/roles?role=${r}`} aria-current={r === pick ? "true" : undefined} className={`flex flex-col gap-0.5 rounded-[10px] p-2.5 ${r === pick ? "bg-tint" : "hover:bg-hover"}`}>
                  <span className="flex items-center gap-2"><strong className={`flex-1 text-[14px] ${r === pick ? "text-brand-text" : ""}`}>{ROLE_LABELS[r]}</strong><span className="tnum text-[12px] text-muted">{n(r)}</span></span>
                  <span className="text-[12px] text-text2">{ROLE_DESCRIPTIONS[r]}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className={`${card} min-w-0 flex-1 rounded-2xl p-5`}>
          <div className="mb-2.5 flex flex-wrap items-center gap-2">
            <h2 className="flex-1 text-[16px] font-bold">Permission matrix</h2>
            <span className="text-[12px] text-muted">The same for every organisation · read-only</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[13px]">
              <thead>
                <tr>
                  <th scope="col" className="border-b border-border px-3.5 py-2.5 text-left text-[12px] font-bold text-text2">Permission</th>
                  {ROLES.map((r) => <th key={r} scope="col" className={`${th} ${r === pick ? "bg-tint text-text" : "text-text2"}`}>{ROLE_LABELS[r]}</th>)}
                </tr>
              </thead>
              {groups.map((g) => (
                <tbody key={g}>
                  <tr><td colSpan={ROLES.length + 1} className="border-b border-border bg-well px-3.5 py-1.5 text-[12px] font-semibold text-text2">{g}</td></tr>
                  {PERMISSIONS.filter((p) => p.group === g).map((p) => (
                    <tr key={p.key}>
                      <th scope="row" className="border-b border-border px-3.5 py-2.5 text-left font-medium">
                        {p.label}
                        {"note" in p && p.note && <div className="text-[12px] font-normal text-text2">{p.note}</div>}
                      </th>
                      {ROLES.map((r) => (
                        <td key={r} className={`${td} ${hl(r)}`}><Box yes={(p.roles as readonly string[]).includes(r)} locked={r === "owner"} label={`${ROLE_LABELS[r]} · ${p.label}`} /></td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        </section>
      </div>
      <p className="text-[12px] text-text2">Who can create channels can be limited to admins in <Link href="/settings/chat" className="font-semibold text-brand-text">Settings → Chat</Link>.</p>
    </div>
  );
}
