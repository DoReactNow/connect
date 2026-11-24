"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@connect/db";
import { joinViaInviteLink, PeopleError } from "@connect/db/people";
import { clientIp } from "@/lib/access";
import { rateLimit } from "@/lib/rate-limit";
import { requireSession } from "@/lib/session";

/** Join an organisation with its invite link as the signed-in person, switch to it and open chat. */
export async function joinWithLinkAction(token: string): Promise<{ ok: false; error: string }> {
  const s = await requireSession();
  const ip = await clientIp();
  // Joins are rare: a person a few times an hour, one network a few dozen (a whole office joining on the same Wi-Fi).
  const [byUser, byIp] = await Promise.all([rateLimit(`join:user:${s.user.id}`, 10, 3600), rateLimit(`join:ip:${ip ?? "unknown"}`, 60, 3600)]);
  if (!byUser.ok || !byIp.ok) return { ok: false, error: "Too many tries — wait a few minutes and try again." };
  let orgId: string;
  try {
    orgId = await joinViaInviteLink(getDb(), String(token), { id: s.user.id, email: s.user.email }, ip);
  } catch (e) {
    if (e instanceof PeopleError) return { ok: false, error: e.message };
    throw e;
  }
  await getDb().update(schema.sessions).set({ activeOrganizationId: orgId }).where(eq(schema.sessions.id, s.session.id));
  redirect("/chat");
}
