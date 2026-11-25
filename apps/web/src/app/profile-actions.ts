"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { audit, getDb, schema } from "@connect/db";
import { TIMEZONES } from "@connect/shared";
import { requireSession } from "@/lib/session";

export type ProfileResult = { ok: true; message?: string } | { ok: false; error: string };

/** Save the signed-in person's own name (shown on leads, timelines and the websites' dashboards). */
export async function saveProfile(form: FormData): Promise<ProfileResult> {
  const { user, session } = await requireSession();
  const name = String(form.get("name") ?? "").replace(/\s+/g, " ").trim();
  if (name.length < 2) return { ok: false, error: "Please enter your full name." };
  if (name.length > 60) return { ok: false, error: "Keep it under 60 characters." };
  if (/@|https?:\/\//i.test(name)) return { ok: false, error: "Use your name, not an email or link." };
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
