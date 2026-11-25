import { redirect } from "next/navigation";
import { and, asc, eq, isNull, ne } from "drizzle-orm";
import { getDb, isAdminRole, isFeatureOn, ROLE_LABELS, schema, withOrg, type Role } from "@connect/db";
import { defaultLevel, LEAD_LEVEL_LABEL, leadScopeOf, listLeadAccessRules } from "@connect/db/leads";
import { BUILTIN_PERMISSIONS, listCustomRoles } from "@connect/db/people";
import { PageHead } from "@/components/settings-ui";
import { requireOrg } from "@/lib/session";
import { LeadAccessAdmin, type AccessRuleRow, type MemberRow } from "./lead-access-admin";

export const dynamic = "force-dynamic";

/**
 * Settings → Lead access (2026-11-26). Owners and admins choose who sees which leads: a default per role, per
 * custom role, and per person — with teams, office locations, people and websites, plus "unassigned leads",
 * "hide contact details" and "export". "Preview as…" shows exactly what someone would see. Rules: packages/db/src/leads/access.ts
 */
export default async function LeadAccessPage({ searchParams }: { searchParams: Promise<{ preview?: string }> }) {
  const sp = await searchParams;
  const { org, role, user } = await requireOrg();
  if (!isAdminRole(role)) redirect("/settings/profile");
  if (!(await isFeatureOn(getDb(), org.id, "leads"))) redirect("/settings");
  const custom = await listCustomRoles(org.id);
  const data = await withOrg(org.id, async (tx) => {
    const rules = await listLeadAccessRules(tx, org.id);
    const members = await tx
      .select({ userId: schema.members.userId, role: schema.members.role, name: schema.users.name, email: schema.users.email, image: schema.users.image })
      .from(schema.members)
      .innerJoin(schema.users, eq(schema.users.id, schema.members.userId))
      .where(and(eq(schema.members.organizationId, org.id), isNull(schema.members.deactivatedAt), ne(schema.members.role, "guest")))
      .orderBy(asc(schema.users.name));
    const teams = await tx.select({ id: schema.teams.id, name: schema.teams.name, locationId: schema.teams.locationId }).from(schema.teams).where(eq(schema.teams.organizationId, org.id)).orderBy(asc(schema.teams.name));
    const tm = await tx.select({ teamId: schema.teamMembers.teamId, userId: schema.teamMembers.userId, role: schema.teamMembers.role }).from(schema.teamMembers).where(eq(schema.teamMembers.organizationId, org.id));
    const locations = await tx.select({ id: schema.locations.id, name: schema.locations.name }).from(schema.locations).where(eq(schema.locations.organizationId, org.id)).orderBy(asc(schema.locations.name));
    const profiles = await tx.select({ userId: schema.memberProfiles.userId, locationId: schema.memberProfiles.locationId }).from(schema.memberProfiles).where(eq(schema.memberProfiles.organizationId, org.id));
    const sources = await tx.select({ id: schema.leadSources.id, name: schema.leadSources.name, short: schema.leadSources.short }).from(schema.leadSources).where(eq(schema.leadSources.organizationId, org.id)).orderBy(asc(schema.leadSources.name));
    const mcr = await tx.select({ userId: schema.memberCustomRoles.userId, roleId: schema.memberCustomRoles.roleId }).from(schema.memberCustomRoles).where(eq(schema.memberCustomRoles.organizationId, org.id));
    const scopes = await Promise.all(members.map((m) => leadScopeOf(tx, org.id, m.userId)));
    return { rules, members, teams, tm, locations, profiles, sources, mcr, scopes };
  });
  const locName = (id: string | null | undefined) => data.locations.find((l) => l.id === id)?.name ?? null;
  const members: MemberRow[] = data.members.map((m, i) => {
    const myTeams = data.tm.filter((t) => t.userId === m.userId).map((t) => ({ ...t, team: data.teams.find((x) => x.id === t.teamId) }));
    const loc = locName(data.profiles.find((p) => p.userId === m.userId)?.locationId) ?? myTeams.map((t) => locName(t.team?.locationId)).find(Boolean) ?? null;
    const cr = data.mcr.find((x) => x.userId === m.userId);
    const s = data.scopes[i]!;
    return {
      userId: m.userId,
      name: m.name || m.email,
      email: m.email,
      image: m.image ?? null,
      role: m.role,
      roleLabel: (cr ? custom.find((c) => c.id === cr.roleId)?.name : null) ?? ROLE_LABELS[m.role as Role] ?? m.role,
      customRoleId: cr?.roleId ?? null,
      teams: myTeams.map((t) => `${t.team?.name ?? "?"}${t.role === "manager" ? " (manager)" : ""}`),
      location: loc,
      level: s.level,
      levelLabel: LEAD_LEVEL_LABEL[s.level],
      from: s.from,
      people: s.userIds ? s.userIds.length : null,
      websites: s.sourceIds?.length ?? null,
      masked: s.maskContact,
      canExport: s.canExport,
      unassigned: s.unassigned,
    };
  });
  const rule = (kind: string, id: string) => data.rules.find((r) => r.subjectKind === kind && r.subjectId === id) ?? null;
  const toRow = (kind: AccessRuleRow["subjectKind"], id: string, label: string, desc: string, def: AccessRuleRow["defaultLevel"], count: number): AccessRuleRow => {
    const r = rule(kind, id);
    return {
      subjectKind: kind, subjectId: id, label, desc, defaultLevel: def, people: count, saved: Boolean(r),
      level: r?.level ?? def, teamIds: r?.teamIds ?? [], locationIds: r?.locationIds ?? [], userIds: r?.userIds ?? [], sourceIds: r?.sourceIds ?? [],
      seeUnassigned: r?.seeUnassigned ?? null, maskContact: r?.maskContact ?? false, canExport: r?.canExport ?? null,
    };
  };
  const nRole = (r: string) => members.filter((m) => m.role === r && !m.customRoleId).length;
  const roleRows: AccessRuleRow[] = [
    toRow("role", "admin", "Admins", "Everyone with the Admin role", "all", nRole("admin")),
    toRow("role", "manager", "Managers", "Everyone with the Manager role", "team", nRole("manager")),
    toRow("role", "member", "Members (sales agents)", "Everyone with the Member role", "own", nRole("member")),
    ...custom.map((c) => toRow("custom_role", c.id, c.name, `Custom role · starts from ${ROLE_LABELS[c.baseRole]}`, defaultLevel(c.baseRole, new Set(c.permissions), c.permissions.includes("see_all_leads") && !(BUILTIN_PERMISSIONS[c.baseRole] as readonly string[]).includes("see_all_leads")), c.members)),
  ];
  const personRows = data.rules
    .filter((r) => r.subjectKind === "user")
    .map((r) => {
      const m = members.find((x) => x.userId === r.subjectId);
      return m ? toRow("user", r.subjectId, m.name, `${m.roleLabel}${m.teams.length ? ` · ${m.teams.join(", ")}` : ""}${m.location ? ` · ${m.location}` : ""}`, "own", 1) : null;
    })
    .filter((x): x is AccessRuleRow => Boolean(x));

  return (
    <div className="flex flex-col gap-4">
      <PageHead
        title="Lead access"
        subtitle={<>Choose who sees which leads when they land. Everyone always sees leads assigned to them; when a lead is moved to someone else, the first person stops seeing it. Owners always see everything.</>}
      />
      <LeadAccessAdmin
        roleRows={roleRows}
        personRows={personRows}
        members={members}
        teams={data.teams.map((t) => ({ id: t.id, name: t.name }))}
        locations={data.locations}
        sources={data.sources}
        isOwner={role === "owner"}
        meId={user.id}
        previewId={sp.preview ?? null}
      />
    </div>
  );
}
