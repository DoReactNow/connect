import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, asc, eq, isNull } from "drizzle-orm";
import { getDb, schema, type Role } from "@connect/db";
import { enforceIp, enforceOfficeLock, touchLastActive } from "./access";
import { auth } from "./auth";
import { expireIfIdle } from "./session-timeout";
import { hasFullName } from "@connect/shared";

/** Signed-in user or redirect to /sign-in. */
export async function requireSession() {
  const h = await headers();
  await expireIfIdle(h); // org's session timeout (Settings → Security)
  const s = await auth.api.getSession({ headers: h });
  if (!s) redirect("/sign-in");
  return s;
}

/** Does this org require two-step sign-in, and has the person set it up? */
export async function twoFactorMissing(orgId: string, user: { twoFactorEnabled?: boolean | null }) {
  if (user.twoFactorEnabled) return false;
  const st = await getDb().query.orgSettings.findFirst({ where: eq(schema.orgSettings.organizationId, orgId), columns: { require2fa: true } });
  return Boolean(st?.require2fa);
}

/** Signed-in user + their active organisation + their role there. Asks for a name first if missing. */
export async function requireOrg(opts: { allowMissing2fa?: boolean } = {}) {
  const s = await requireSession();
  if (!hasFullName(s.user.name)) redirect("/welcome"); // first + last name required
  const db = getDb();
  let orgId = s.session.activeOrganizationId ?? null;

  // Deactivated members (Settings → Members) are treated as not in the organisation.
  const active = (o: string) =>
    db.query.members.findFirst({ where: and(eq(schema.members.organizationId, o), eq(schema.members.userId, s.user.id), isNull(schema.members.deactivatedAt)) });
  let member = orgId ? await active(orgId) : undefined;

  if (!member) {
    // No (valid) active org on this session: fall back to the first active membership.
    member = await db.query.members.findFirst({ where: and(eq(schema.members.userId, s.user.id), isNull(schema.members.deactivatedAt)), orderBy: asc(schema.members.createdAt) });
    if (!member) {
      // Get started: join your company or create one. /start applies the office network lock itself (on a locked
      // office network: "Join <company>" stays, "Create" is hidden) — blocking here stopped new staff from joining.
      redirect("/start");
    }
    orgId = member.organizationId;
    await db.update(schema.sessions).set({ activeOrganizationId: orgId }).where(eq(schema.sessions.id, s.session.id));
  }

  const org = await db.query.organizations.findFirst({ where: eq(schema.organizations.id, member.organizationId) });
  if (!org) redirect("/start");
  await enforceOfficeLock(s.user, org.id, s.session.id); // office network lock (Settings → Access)
  await enforceIp(org.id, s.user.id, member.role); // IP access rules (Settings → Access)
  if (!opts.allowMissing2fa && (await twoFactorMissing(org.id, s.user))) redirect("/setup-2fa");
  void touchLastActive(org.id, s.user.id);
  return { ...s, org, role: member.role as Role };
}
