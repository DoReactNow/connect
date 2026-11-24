"use server";

import { revalidatePath } from "next/cache";
import { schema, withOrg } from "@connect/db";
import { requireOrg } from "@/lib/session";

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export async function saveNotificationPrefs(form: FormData): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const { org, user } = await requireOrg();
  const dndStart = String(form.get("dndStart") ?? "22:00");
  const dndEnd = String(form.get("dndEnd") ?? "08:00");
  if (!HHMM.test(dndStart) || !HHMM.test(dndEnd)) return { ok: false, error: "Times must look like 22:00" };
  const keywords = String(form.get("keywords") ?? "")
    .split(",")
    .map((k) => k.trim().toLowerCase())
    .filter((k) => k.length >= 2 && k.length <= 40)
    .slice(0, 20);
  const days = form.getAll("dndDays").map(Number).filter((d) => d >= 1 && d <= 7);
  const values = {
    dms: form.get("dms") === "on",
    mentions: form.get("mentions") === "on",
    threadReplies: form.get("threadReplies") === "on",
    allChannelMessages: form.get("allChannelMessages") === "on",
    keywords,
    emailMissed: form.get("emailMissed") === "on",
    dndEnabled: form.get("dndEnabled") === "on",
    dndStart,
    dndEnd,
    dndDays: days.length ? days : [1, 2, 3, 4, 5, 6, 7],
    updatedAt: new Date(),
  };
  await withOrg(org.id, (tx) =>
    tx
      .insert(schema.notificationPrefs)
      .values({ organizationId: org.id, userId: user.id, ...values })
      .onConflictDoUpdate({ target: [schema.notificationPrefs.organizationId, schema.notificationPrefs.userId], set: values }),
  );
  revalidatePath("/settings/notifications");
  return { ok: true, message: "Saved." };
}
