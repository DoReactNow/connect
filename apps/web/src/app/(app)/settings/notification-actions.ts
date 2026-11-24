"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { schema, withOrg } from "@connect/db";
import { DEFAULT_PUSH_OFF, isNotifyType, isPushOptIn, type NotifyType } from "@connect/db/people";
import { requireOrg } from "@/lib/session";

type R = { ok: true; message?: string } | { ok: false; error: string };
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

type Prefs = typeof schema.notificationPrefs.$inferSelect;
type Patch = Partial<Omit<Prefs, "organizationId" | "userId">>;

/** Upsert part of the person's notification settings in this organisation. */
async function patch(orgId: string, userId: string, values: Patch) {
  const v = { ...values, updatedAt: new Date() };
  await withOrg(orgId, (tx) =>
    tx
      .insert(schema.notificationPrefs)
      .values({ organizationId: orgId, userId, ...v })
      .onConflictDoUpdate({ target: [schema.notificationPrefs.organizationId, schema.notificationPrefs.userId], set: v }),
  );
  revalidatePath("/settings/notifications");
}

async function current(orgId: string, userId: string) {
  return withOrg(orgId, (tx) => tx.query.notificationPrefs.findFirst({ where: and(eq(schema.notificationPrefs.organizationId, orgId), eq(schema.notificationPrefs.userId, userId)) }));
}

const DEFAULT_ON: Record<NotifyType, boolean> = {
  dms: true, mentions: true, threadReplies: true, keywords: true, allChannelMessages: false,
  taskAssigned: true, taskDueSoon: true, taskOverdue: true, taskComments: true, taskReview: true, reactions: true,
};

/**
 * One cell of the Desktop / Mobile grid. The row's own column (dms, mentions, …) stays on while either device is on,
 * and goes off when both are off — then nothing is made for that type, not even in the bell.
 * Keyword alerts have no column of their own: they're on when there are keywords.
 */
export async function setNotifyCell(type: string, device: "desktop" | "mobile", on: boolean): Promise<R> {
  const { org, user } = await requireOrg();
  if (!isNotifyType(type) || (device !== "desktop" && device !== "mobile")) return { ok: false, error: "Unknown setting" };
  const p = await current(org.id, user.id);
  if (isPushOptIn(type)) {
    // Reactions: pushes start off and are separate from the in-app switch (Activity still shows them).
    const off = new Set((device === "desktop" ? p?.desktopOff : p?.mobileOff) ?? DEFAULT_PUSH_OFF);
    off[on ? "delete" : "add"](type);
    await patch(org.id, user.id, device === "desktop" ? { desktopOff: [...off] } : { mobileOff: [...off] });
    return { ok: true };
  }
  const master = type === "keywords" ? true : ((p?.[type as keyof Prefs] as boolean | undefined) ?? DEFAULT_ON[type]);
  let desktopOff = new Set<string>(p?.desktopOff ?? DEFAULT_PUSH_OFF);
  let mobileOff = new Set<string>(p?.mobileOff ?? DEFAULT_PUSH_OFF);
  if (!master) {
    // The type was off everywhere: switching one device on leaves the other one off.
    desktopOff.add(type);
    mobileOff.add(type);
  }
  (device === "desktop" ? desktopOff : mobileOff)[on ? "delete" : "add"](type);
  const anyOn = !desktopOff.has(type) || !mobileOff.has(type);
  if (!anyOn && type !== "keywords") {
    // Both off → the type is off; clear the device lists so turning it back on later starts from "both on".
    desktopOff = new Set([...desktopOff].filter((k) => k !== type));
    mobileOff = new Set([...mobileOff].filter((k) => k !== type));
  }
  const values: Patch = { desktopOff: [...desktopOff], mobileOff: [...mobileOff] };
  if (type !== "keywords") (values as Record<string, unknown>)[type] = anyOn;
  await patch(org.id, user.id, values);
  return { ok: true };
}

const FLAGS = ["emailMissed", "dndEnabled", "reactions"] as const;

/** A single on/off setting that isn't in the grid (Delivery and Do-not-disturb switches). */
export async function setNotifyFlag(key: string, on: boolean): Promise<R> {
  const { org, user } = await requireOrg();
  if (!FLAGS.includes(key as never)) return { ok: false, error: "Unknown setting" };
  await patch(org.id, user.id, { [key]: on } as Patch);
  return { ok: true };
}

/** Keyword alerts: lower-case words or short phrases, 2–40 characters, up to 20. */
export async function saveKeywords(list: string[]): Promise<R> {
  const { org, user } = await requireOrg();
  const keywords = [...new Set(list.map((k) => String(k).trim().toLowerCase()).filter((k) => k.length >= 2 && k.length <= 40))].slice(0, 20);
  await patch(org.id, user.id, { keywords });
  return { ok: true };
}

/** Do-not-disturb hours and days (a text form, so it keeps its Save button). */
export async function saveNotificationPrefs(form: FormData): Promise<R> {
  const { org, user } = await requireOrg();
  const dndStart = String(form.get("dndStart") ?? "22:00");
  const dndEnd = String(form.get("dndEnd") ?? "08:00");
  if (!HHMM.test(dndStart) || !HHMM.test(dndEnd)) return { ok: false, error: "Times must look like 22:00" };
  const days = form.getAll("dndDays").map(Number).filter((d) => d >= 1 && d <= 7);
  await patch(org.id, user.id, { dndStart, dndEnd, dndDays: days.length ? days : [1, 2, 3, 4, 5, 6, 7] });
  return { ok: true, message: "Saved." };
}
