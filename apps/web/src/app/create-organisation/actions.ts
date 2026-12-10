"use server";

import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@connect/db";
import { createOrganization, PeopleError, slugAvailable, slugify, slugProblem } from "@connect/db/people";
import { clientIp, logOfficeBlock, officeLockNow } from "@/lib/access";
import { officeAllowsNewOrg } from "@connect/db/access";
import { requireSession } from "@/lib/session";
import { fullNameProblem, hasFullName } from "@connect/shared";

export async function checkSlug(raw: string): Promise<{ slug: string; ok: boolean; problem: string | null }> {
  await requireSession();
  const slug = slugify(raw);
  const problem = slugProblem(slug);
  if (problem) return { slug, ok: false, problem };
  return (await slugAvailable(getDb(), slug)) ? { slug, ok: true, problem: null } : { slug, ok: false, problem: "Already taken — try another" };
}

const MAX_OWNED = 5; // stop runaway sign-ups; raise for real customers on request

/** Wizard step 2 → creates the organisation and makes it the active one on this device. */
export async function createOrgAction(input: { name: string; slug: string; logo: string | null; template: string; teamSize: string | null; industry: string | null; myName?: string }) {
  const s = await requireSession();
  const db = getDb();
  // Office network lock: no new organisations from a locked office network
  const office = await officeLockNow({ userId: s.user.id, email: s.user.email });
  if (!officeAllowsNewOrg(office.lock)) {
    await logOfficeBlock(office.lock, office.ip, { userId: s.user.id, email: s.user.email }, "create_org", { name: String(input.name ?? "").slice(0, 80) });
    return { ok: false as const, error: "On this office network you can only use your company’s JD Connect — creating or joining another organisation is switched off." };
  }
  const myName = input.myName?.trim().slice(0, 80);
  if (!hasFullName(s.user.name) && fullNameProblem(myName)) return { ok: false as const, error: fullNameProblem(myName)! };
  const [owned] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.members).where(and(eq(schema.members.userId, s.user.id), eq(schema.members.role, "owner")));
  if ((owned?.n ?? 0) >= MAX_OWNED) return { ok: false as const, error: `You already own ${MAX_OWNED} organisations. Write to support to add more.` };
  try {
    if (myName && !hasFullName(s.user.name)) await db.update(schema.users).set({ name: myName }).where(eq(schema.users.id, s.user.id));
    const org = await createOrganization(db, { userId: s.user.id, ip: await clientIp() }, input);
    await db.update(schema.sessions).set({ activeOrganizationId: org.id }).where(eq(schema.sessions.id, s.session.id));
    return { ok: true as const, ...org };
  } catch (e) {
    if (e instanceof PeopleError) return { ok: false as const, error: e.message };
    throw e;
  }
}
