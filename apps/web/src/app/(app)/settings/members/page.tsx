import { redirect } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import { can, getDb, schema, withOrg } from "@connect/db";
import { activeUserIds, billingMonth } from "@connect/db/billing";
import { customRoleAssignments, getInviteLink, inviteStatus, isErasedEmail, listCustomRoles, listInvites, listMembers, memberActivity } from "@connect/db/people";
import { appUrl } from "@/lib/mail";
import { requireOrg } from "@/lib/session";
import { MembersAdmin } from "./members-admin";
import { getUserTz } from "../user-tz";

export const dynamic = "force-dynamic";

export default async function MembersPage() {
  const { org, role, user } = await requireOrg();
  if (!can(role, "members.manage")) redirect("/settings/profile");
  const db = getDb();
  const tz = await getUserTz(user.id);
  const [members, invites, teams, teamRows, billable, activity, titles, link] = await Promise.all([
    listMembers(db, org.id),
    listInvites(db, org.id),
    withOrg(org.id, (tx) => tx.select({ id: schema.teams.id, name: schema.teams.name }).from(schema.teams).where(eq(schema.teams.organizationId, org.id))),
    withOrg(org.id, (tx) => tx.select({ userId: schema.teamMembers.userId, teamId: schema.teamMembers.teamId }).from(schema.teamMembers).where(eq(schema.teamMembers.organizationId, org.id))),
    activeUserIds(db, org.id, billingMonth(new Date())), // same rule as Plan & billing
    memberActivity(db, org.id),
    withOrg(org.id, (tx) => tx.select({ userId: schema.memberProfiles.userId, title: schema.memberProfiles.title }).from(schema.memberProfiles).where(eq(schema.memberProfiles.organizationId, org.id))),
    getInviteLink(db, org.id),
  ]);
  const [customRoles, customOf] = await Promise.all([listCustomRoles(org.id), customRoleAssignments(org.id)]);
  // "Delete my account" requests in this organisation (audit log), so admins can finish them
  const asked = new Set(
    members.length
      ? (await getDb().select({ id: schema.auditLog.targetId }).from(schema.auditLog).where(and(eq(schema.auditLog.organizationId, org.id), eq(schema.auditLog.action, "account.deletion_requested"), inArray(schema.auditLog.targetId, members.map((m) => m.userId))))).map((r) => r.id)
      : [],
  );
  const photos = new Map(
    members.length ? (await getDb().select({ id: schema.users.id, image: schema.users.image }).from(schema.users).where(inArray(schema.users.id, members.map((m) => m.userId)))).map((r) => [r.id, r.image]) : [],
  );
  const billed = new Set(billable);
  const teamName = new Map(teams.map((t) => [t.id, t.name]));
  return (
    <MembersAdmin
      orgName={org.name}
      tz={tz}
      meId={user.id}
      myRole={role}
      teams={teams}
      activeThisMonth={billable.length}
      inviteLink={{ url: link.token ? appUrl(`/join/${link.token}`) : null, domains: link.domains }}
      customRoles={customRoles.map((r) => ({ id: r.id, name: r.name, baseRole: r.baseRole }))}
      members={members.map((m) => ({
        customRoleId: customOf.get(m.userId) ?? null,
        external: m.external,
        userId: m.userId,
        name: m.name || m.email,
        image: photos.get(m.userId) ?? null,
        email: m.email,
        role: m.role,
        joinedAt: m.joinedAt.toISOString(),
        lastActiveAt: (m.lastActiveAt ?? m.lastSession)?.toISOString() ?? null,
        deactivated: Boolean(m.deactivatedAt),
        deletion: isErasedEmail(m.email) ? "erased" : asked.has(m.userId) ? "requested" : null,
        twoFactor: Boolean(m.twoFactor),
        teams: teamRows.filter((t) => t.userId === m.userId).map((t) => teamName.get(t.teamId) ?? "").filter(Boolean),
        title: titles.find((t) => t.userId === m.userId)?.title ?? null,
        billed: billed.has(m.userId),
        channels: activity.get(m.userId)?.channels ?? 0,
        openTasks: activity.get(m.userId)?.openTasks ?? 0,
        devices: activity.get(m.userId)?.devices ?? [],
      }))}
      invites={invites.map(({ inv, inviter }) => ({
        id: inv.id,
        email: inv.email,
        role: inv.role ?? "member",
        external: inv.external,
        status: inviteStatus(inv),
        expiresAt: inv.expiresAt.toISOString(),
        inviter: inviter ?? "",
        team: inv.teamId ? (teamName.get(inv.teamId) ?? null) : null,
        url: appUrl(`/invite/${inv.id}`),
      }))}
    />
  );
}
