"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { audit, getDb, schema } from "@connect/db";
import { TIMEZONES } from "@connect/shared";
import { requireSession } from "@/lib/session";
import { fullNameProblem, joinName } from "@connect/shared";

export type ProfileResult = { ok: true; message?: string } | { ok: false; error: string };

/** Save the signed-in person's own name (shown on leads, timelines and the websites' dashboards). */
export async function saveProfile(form: FormData): Promise<ProfileResult> {
  const { user, session } = await requireSession();
  // First and last name are both required (Amit 2026-11-26) — welcome page sends them as two fields
  const first = form.get("firstName"), last = form.get("lastName");
  const name = (first != null || last != null ? joinName(String(first ?? ""), String(last ?? "")) : String(form.get("name") ?? "")).replace(/\s+/g, " ").trim();
  if (first != null && !String(first).trim()) return { ok: false, error: "Enter your first name." };
  if (last != null && !String(last).trim()) return { ok: false, error: "Enter your last name." };
  const problem = fullNameProblem(name);
  if (problem) return { ok: false, error: problem };
  const db = getDb();
  await db.update(schema.users).set({ name }).where(eq(schema.users.id, user.id));
  await audit(db, { organizationId: session.activeOrganizationId ?? null, actorUserId: user.id, action: "user.profile_updated", data: { name } });
  revalidatePath("/", "layout");
  return { ok: true, message: "Saved." };
}

/** Save the signed-in person's time zone only (Settings → Profile → Work). Same rule as Appearance's savePersonal. */
export async function saveTimezone(tz: string): Promise<ProfileResult> {
  const { user } = await requireSession();
  if (!TIMEZONES.some((z) => z.id === tz)) return { ok: false, error: "Pick a time zone from the list" };
  await getDb().insert(schema.userPrefs).values({ userId: user.id, timezone: tz }).onConflictDoUpdate({ target: schema.userPrefs.userId, set: { timezone: tz, updatedAt: new Date() } });
  revalidatePath("/", "layout");
  return { ok: true };
}
