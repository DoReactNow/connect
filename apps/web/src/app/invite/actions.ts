"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@connect/db";
import { acceptInvite, PeopleError } from "@connect/db/people";
import { clientIp, logOfficeBlock, officeLockNow } from "@/lib/access";
import { officeAllowsNewOrg } from "@connect/db/access";
import { requireSession } from "@/lib/session";

/** Accept an invite as the signed-in person, switch to that organisation and open chat. */
export async function acceptInviteAction(id: string): Promise<{ ok: false; error: string }> {
  const s = await requireSession();
  const inv = await getDb().query.invitations.findFirst({ where: eq(schema.invitations.id, String(id)), columns: { organizationId: true } });
  const office = await officeLockNow({ userId: s.user.id, email: s.user.email });
  if (!officeAllowsNewOrg(office.lock, inv?.organizationId)) {
    await logOfficeBlock(office.lock, office.ip, { userId: s.user.id, email: s.user.email }, "join_other_org", { via: "invite", orgId: inv?.organizationId });
    return { ok: false, error: "On this office network you can only use your company’s JD Connect — creating or joining another organisation is switched off." };
  }
  let orgId: string;
  try {
    orgId = await acceptInvite(getDb(), id, { id: s.user.id, email: s.user.email, name: s.user.name }, await clientIp());
  } catch (e) {
    if (e instanceof PeopleError) return { ok: false, error: e.message };
    throw e;
  }
  await getDb().update(schema.sessions).set({ activeOrganizationId: orgId }).where(eq(schema.sessions.id, s.session.id));
  redirect("/chat");
}
