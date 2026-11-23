"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { audit, getDb, schema } from "@connect/db";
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
