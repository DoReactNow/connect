"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@connect/db";
import { officeAllowsNewOrg } from "@connect/db/access";
import { domainOrgFor, joinByDomain } from "@connect/db/people";
import { clientIp, officeLockNow } from "@/lib/access";
import { requireSession } from "@/lib/session";

/** "Join JD Fusion" on /start: join the organisation that owns your email's domain, then open it. */
export async function joinCompanyAction(): Promise<{ ok: false; error: string }> {
  const s = await requireSession();
  const db = getDb();
  const org = await domainOrgFor(db, { id: s.user.id, email: s.user.email });
  if (!org) return { ok: false, error: "You can't join that organisation with this email — ask its admin to invite you." };
  const office = await officeLockNow({ userId: s.user.id, email: s.user.email });
  if (!officeAllowsNewOrg(office.lock, org.id)) return { ok: false, error: "This network doesn't allow joining that organisation." };
  const orgId = await joinByDomain(db, { id: s.user.id, email: s.user.email }, await clientIp());
  if (!orgId) return { ok: false, error: "Couldn't join — ask its admin to invite you." };
  await db.update(schema.sessions).set({ activeOrganizationId: orgId }).where(eq(schema.sessions.id, s.session.id));
  redirect("/");
}

/** "Open JD Fusion" when you're already in one and came to create another. */
export async function openOrgAction(orgId: string): Promise<void> {
  const s = await requireSession();
  const m = await getDb().query.members.findFirst({ where: (t, { and, eq: e, isNull }) => and(e(t.organizationId, String(orgId)), e(t.userId, s.user.id), isNull(t.deactivatedAt)) });
  if (m) await getDb().update(schema.sessions).set({ activeOrganizationId: m.organizationId }).where(eq(schema.sessions.id, s.session.id));
  redirect("/");
}
