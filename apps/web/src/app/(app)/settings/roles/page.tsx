import Link from "next/link";
import { redirect } from "next/navigation";
import { and, eq, isNull, sql } from "drizzle-orm";
import { can, getDb, isAdminRole, ROLE_LABELS, ROLES, schema } from "@connect/db";
import { listCustomRoles, listRoleDefaults, PERMISSION_KEYS, type PermissionKey } from "@connect/db/people";
import { PageHead, Section } from "@/components/settings-ui";
import { CustomRoles } from "./roles-admin";
import { PermissionMatrix, type MatrixColumn } from "./permission-matrix";
import { requireOrg } from "@/lib/session";
import { getT } from "@/lib/i18n/server";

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
  const t = await getT();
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
      <PageHead title={t("admin.roles.title")} subtitle={<>{t("admin.roles.subtitle", { org: org.name })} <Link href="/settings/members" className="font-semibold text-brand-text">{t("admin.members.title")}</Link>{t("admin.roles.subtitleAfter")}</>} />
      <PermissionMatrix columns={columns} canEdit={isAdminRole(role)} pick={pick} />
      <Section id="custom" title={t("admin.roles.customTitle")} desc={t("admin.roles.customDesc")}>
        <CustomRoles roles={custom.map((c) => ({ id: c.id, name: c.name, description: c.description, baseRole: c.baseRole, permissions: c.permissions, members: c.members }))} canEdit={isAdminRole(role)} defaults={defaults} />
      </Section>
      <p className="text-[12px] text-text2">{t("admin.roles.chatPre")} <Link href="/settings/chat" className="font-semibold text-brand-text">{t("admin.roles.chatLink")}</Link>{t("admin.roles.chatPost")} {t("admin.roles.leadsPre")} <Link href="/settings/lead-access" className="font-semibold text-brand-text">{t("admin.roles.leadsLink")}</Link>{t("admin.roles.leadsPost")}</p>
    </div>
  );
}
