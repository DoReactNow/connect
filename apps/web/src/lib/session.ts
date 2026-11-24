import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { getDb, schema, type Role } from "@connect/db";
import { touchActivity } from "@connect/db/billing";
import { enforceIp } from "./access";
import { auth } from "./auth";

/** Signed-in user or redirect to /sign-in. */
export async function requireSession() {
  const s = await auth.api.getSession({ headers: await headers() });
  if (!s) redirect("/sign-in");
  return s;
}

/** Signed-in user + their active organisation + their role there. Asks for a name first if missing. */
export async function requireOrg() {
  const s = await requireSession();
  if (!s.user.name?.trim()) redirect("/welcome");
  const db = getDb();
  let orgId = s.session.activeOrganizationId ?? null;

  let member = orgId
    ? await db.query.members.findFirst({ where: and(eq(schema.members.organizationId, orgId), eq(schema.members.userId, s.user.id)) })
    : undefined;

  if (!member) {
    // No (valid) active org on this session: fall back to the first membership.
    member = await db.query.members.findFirst({ where: eq(schema.members.userId, s.user.id) });
    if (!member) redirect("/no-organisation");
    orgId = member.organizationId;
    await db.update(schema.sessions).set({ activeOrganizationId: orgId }).where(eq(schema.sessions.id, s.session.id));
  }

  const org = await db.query.organizations.findFirst({ where: eq(schema.organizations.id, member.organizationId) });
  if (!org) redirect("/no-organisation");
  await enforceIp(org.id, s.user.id, member.role); // IP access rules (Settings → Access)
  await touchActivity(db, org.id, s.user.id).catch(() => {}); // counts as "active this month" (Plan & billing)
  return { ...s, org, role: member.role as Role };
}
