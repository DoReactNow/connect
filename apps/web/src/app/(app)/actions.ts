"use server";

import { revalidatePath } from "next/cache";
import { audit, FEATURE_KEYS, getDb, isAdminRole, schema, type FeatureKey } from "@connect/db";
import { logError } from "@connect/shared";
import { notificationsQueue } from "@/lib/queue";
import { requireOrg } from "@/lib/session";

export async function sendTestNotification(): Promise<{ ok: boolean; message: string }> {
  const { user, org } = await requireOrg();
  const db = getDb();
  try {
    const [n] = await db
      .insert(schema.notifications)
      .values({
        organizationId: org.id,
        userId: user.id,
        kind: "system.test",
        title: "Test notification",
        body: `Hello ${user.name || user.email} — notifications are working for ${org.name}.`,
        url: "/activity",
      })
      .returning({ id: schema.notifications.id });
    await notificationsQueue().add("deliver", { notificationId: n!.id });
    await audit(db, { organizationId: org.id, actorUserId: user.id, action: "notification.test_sent", targetType: "notification", targetId: n!.id });
    return { ok: true, message: "Sent. It should appear in the bell and as a desktop notification in a moment." };
  } catch (err) {
    logError("web", "sendTestNotification failed", err);
    return { ok: false, message: "Could not send. Is the worker and Redis running?" };
  }
}

export async function setFeature(feature: FeatureKey, enabled: boolean) {
  const { user, org, role } = await requireOrg();
  if (!isAdminRole(role)) throw new Error("Only owners and admins can change features");
  if (!FEATURE_KEYS.includes(feature) || feature === "calls") throw new Error("Unknown or locked feature");
  const db = getDb();
  await db
    .insert(schema.orgFeatures)
    .values({ organizationId: org.id, feature, enabled, updatedBy: user.id })
    .onConflictDoUpdate({
      target: [schema.orgFeatures.organizationId, schema.orgFeatures.feature],
      set: { enabled, updatedBy: user.id, updatedAt: new Date() },
    });
  await audit(db, { organizationId: org.id, actorUserId: user.id, action: "feature.toggled", targetType: "feature", targetId: feature, data: { enabled } });
  revalidatePath("/settings");
  revalidatePath("/");
}
