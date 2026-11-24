"use server";

import { revalidatePath } from "next/cache";
import { getDb, schema } from "@connect/db";
import { TIMEZONES } from "@connect/shared";
import { requireOrg } from "@/lib/session";

type R = { ok: true; message?: string } | { ok: false; error: string };

async function save(userId: string, set: Partial<typeof schema.userPrefs.$inferInsert>) {
  await getDb().insert(schema.userPrefs).values({ userId, ...set }).onConflictDoUpdate({ target: schema.userPrefs.userId, set: { ...set, updatedAt: new Date() } });
  revalidatePath("/settings/appearance");
}

/** Settings → Appearance → Clock (12-hour / 24-hour). */
export async function saveClock(clock: string): Promise<R> {
  const { user } = await requireOrg();
  if (clock !== "12h" && clock !== "24h") return { ok: false, error: "Pick 12-hour or 24-hour" };
  await save(user.id, { clock });
  revalidatePath("/", "layout"); // every screen's times follow it
  return { ok: true };
}

/** Settings → Appearance → Week starts on (Monday / Sunday). */
export async function saveWeekStart(day: string): Promise<R> {
  const { user } = await requireOrg();
  if (day !== "mon" && day !== "sun") return { ok: false, error: "Pick Monday or Sunday" };
  await save(user.id, { weekStart: day });
  revalidatePath("/", "layout"); // calendars and "This week" follow it
  return { ok: true };
}

/** Settings → Appearance → Time zone (same value as My profile used to set). */
export async function saveTimezone(tz: string): Promise<R> {
  const { user } = await requireOrg();
  if (!TIMEZONES.some((t) => t.id === tz)) return { ok: false, error: "Pick a time zone from the list" };
  await save(user.id, { timezone: tz });
  revalidatePath("/", "layout");
  return { ok: true, message: "Saved. Dates and reminders now use this time zone." };
}
