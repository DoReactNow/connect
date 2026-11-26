import { headers } from "next/headers";
import { and, asc, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@connect/db";
import { officeAllowsNewOrg } from "@connect/db/access";
import { acceptInvite, domainOrgFor, joinByDomain, PeopleError, pendingInvitesFor } from "@connect/db/people";
import { auth } from "@/lib/auth";
import { clientIp, officeLockNow } from "@/lib/access";

export const dynamic = "force-dynamic";

/**
 * Phone "Get started" (same as the website's /start): signed in, not in an organisation yet.
 * GET → { domainOrg, invites, orgs }   POST { join: true } | { invite: id } | { open: orgId } → { ok, orgId }
 */
async function session() {
  return auth.api.getSession({ headers: await headers() });
}
const myOrgs = (userId: string) =>
  getDb()
    .select({ id: schema.organizations.id, name: schema.organizations.name })
    .from(schema.members)
    .innerJoin(schema.organizations, eq(schema.organizations.id, schema.members.organizationId))
    .where(and(eq(schema.members.userId, userId), isNull(schema.members.deactivatedAt)))
    .orderBy(asc(schema.members.createdAt));

export async function GET() {
  const s = await session();
  if (!s) return Response.json({ error: "unauthorized" }, { status: 401 });
  const db = getDb();
  const user = { id: s.user.id, email: s.user.email };
  const [domainOrg, invites, orgs, office] = await Promise.all([domainOrgFor(db, user), pendingInvitesFor(db, s.user.email), myOrgs(s.user.id), officeLockNow({ userId: s.user.id, email: s.user.email })]);
  return Response.json({
    email: s.user.email,
    domainOrg: domainOrg && officeAllowsNewOrg(office.lock, domainOrg.id) ? domainOrg : null,
    invites: invites.map((i) => ({ id: i.id, orgName: i.orgName, role: i.role ?? "member" })),
    orgs,
    canCreate: officeAllowsNewOrg(office.lock),
  });
}

export async function POST(req: Request) {
  const s = await session();
  if (!s) return Response.json({ error: "unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { join?: boolean; invite?: string; open?: string };
  const db = getDb();
  const user = { id: s.user.id, email: s.user.email, name: s.user.name };
  const ip = await clientIp();
  let orgId: string | null = null;
  try {
    if (body.join) {
      const org = await domainOrgFor(db, user);
      const office = await officeLockNow({ userId: user.id, email: user.email });
      if (org && officeAllowsNewOrg(office.lock, org.id)) orgId = await joinByDomain(db, user, ip);
    } else if (body.invite) {
      const inv = await db.query.invitations.findFirst({ where: eq(schema.invitations.id, String(body.invite)), columns: { organizationId: true } });
      const office = await officeLockNow({ userId: user.id, email: user.email });
      if (inv && officeAllowsNewOrg(office.lock, inv.organizationId)) orgId = await acceptInvite(db, String(body.invite), user, ip);
    } else if (body.open) {
      orgId = (await myOrgs(user.id)).find((o) => o.id === body.open)?.id ?? null;
    }
  } catch (e) {
    if (e instanceof PeopleError) return Response.json({ error: e.message }, { status: 400 });
    throw e;
  }
  if (!orgId) return Response.json({ error: "Couldn't join — ask the organisation's admin to invite you." }, { status: 400 });
  await db.update(schema.sessions).set({ activeOrganizationId: orgId }).where(eq(schema.sessions.id, s.session.id));
  return Response.json({ ok: true, orgId });
}
