import Link from "next/link";
import { redirect } from "next/navigation";
import { and, eq, isNull, sql } from "drizzle-orm";
import { can, getDb, isAdminRole, ROLE_LABELS, ROLES, schema } from "@connect/db";
import { listCustomRoles, listRoleDefaults, PERMISSION_KEYS, type PermissionKey } from "@connect/db/people";
import { PageHead, Section } from "@/components/settings-ui";
import { CustomRoles } from "./roles-admin";
import { PermissionMatrix, type MatrixColumn } from "./permission-matrix";
import { requireOrg } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * Roles & permissions (design board SetRoles; editable 2026-12-09). One matrix: Owner and Admin (always everything),
 * Manager / Member / Guest as this organisation has set them (org_role_defaults), then the organisation's custom
 * roles. Owners and admins click boxes and Save changes; every change is in the audit log and applies straight away
 * on the website and the phone. Below: create, rename and delete custom roles.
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
  const [custom, builtin] = await Promise.all([listCustomRoles(org.id), listRoleDefaults(org.id)]);
  const columns: MatrixColumn[] = [
    ...ROLES.map((r): MatrixColumn => {
      const b = builtin.find((x) => x.role === r);
      return { key: r, label: ROLE_LABELS[r], kind: b ? "builtin" : "locked", guestBased: r === "guest", members: n(r), perms: b ? b.permissions : [...PERMISSION_KEYS], changed: b?.changed ?? [] };
    }),
    ...custom.map((c): MatrixColumn => ({ key: c.id, label: c.name, kind: "custom", guestBased: c.baseRole === "guest", members: c.members, perms: c.permissions, changed: [] })),
  ];
  const pick = columns.some((c) => c.key === sp.role) ? sp.role! : "manager";
  // What a new custom role starts with: the starting role as this organisation has it
  const defaults = Object.fromEntries(builtin.map((b) => [b.role, b.permissions])) as Record<"manager" | "member" | "guest", PermissionKey[]>;

  return (
    <div className="flex flex-col gap-4">
      <PageHead title="Roles & permissions" subtitle={<>Control what each role can do across {org.name}. Change someone’s role in <Link href="/settings/members" className="font-semibold text-brand-text">Members</Link>.</>} />
      <PermissionMatrix columns={columns} canEdit={isAdminRole(role)} pick={pick} />
      <Section id="custom" title="Custom roles" desc="Start from Member, Manager or Guest and switch permissions on or off. Give a custom role to someone in Members.">
        <CustomRoles roles={custom.map((c) => ({ id: c.id, name: c.name, description: c.description, baseRole: c.baseRole, permissions: c.permissions, members: c.members }))} canEdit={isAdminRole(role)} defaults={defaults} />
      </Section>
      <p className="text-[12px] text-text2">Who can create channels can also be limited to admins in <Link href="/settings/chat" className="font-semibold text-brand-text">Settings → Chat</Link>. Who sees which leads is set in <Link href="/settings/lead-access" className="font-semibold text-brand-text">Settings → Lead access</Link>.</p>
    </div>
  );
}
