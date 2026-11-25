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

// ---------- Round 2 (R2-10): density, text size, accent — web + phone ----------

const DENSITY = ["comfortable", "compact"] as const;
const TEXT = ["small", "default", "large"] as const;
const ACCENT = ["indigo", "blue", "green", "amber", "rose"] as const;

/** Settings → Appearance → Density (Comfortable / Compact). */
export async function saveDensity(v: string): Promise<R> {
  const { user } = await requireOrg();
  if (!(DENSITY as readonly string[]).includes(v)) return { ok: false, error: "Pick Comfortable or Compact" };
  await save(user.id, { density: v as (typeof DENSITY)[number] });
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Settings → Appearance → Text size (Small / Default / Large). */
export async function saveTextSize(v: string): Promise<R> {
  const { user } = await requireOrg();
  if (!(TEXT as readonly string[]).includes(v)) return { ok: false, error: "Pick Small, Default or Large" };
  await save(user.id, { textSize: v as (typeof TEXT)[number] });
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Settings → Appearance → Accent colour. */
export async function saveAccent(v: string): Promise<R> {
  const { user } = await requireOrg();
  if (!(ACCENT as readonly string[]).includes(v)) return { ok: false, error: "Pick one of the colours" };
  await save(user.id, { accent: v as (typeof ACCENT)[number] });
  revalidatePath("/", "layout");
  return { ok: true };
}

/** App language (R2-11): English or Hindi, on the website, desktop and phone. */
export async function saveLanguage(v: string): Promise<R> {
  const { user } = await requireOrg();
  if (v !== "en" && v !== "hi") return { ok: false, error: "Pick English or Hindi" };
  await save(user.id, { language: v });
  revalidatePath("/", "layout");
  return { ok: true };
}
