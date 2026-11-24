"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@connect/db";
import { acceptInvite, PeopleError } from "@connect/db/people";
import { clientIp } from "@/lib/access";
import { requireSession } from "@/lib/session";

/** Accept an invite as the signed-in person, switch to that organisation and open chat. */
export async function acceptInviteAction(id: string): Promise<{ ok: false; error: string }> {
  const s = await requireSession();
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
