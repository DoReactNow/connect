"use server";

import { notificationsRead } from "@/lib/effects";
import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { audit, getDb, isFeatureOn, schema, withOrg } from "@connect/db";
import { markThreadRead, messagesForSummary, snoozeItem, weekOf } from "@connect/db/home";
import { permissionsOf } from "@connect/db/people";
import { viewerFor } from "@connect/db/tasks";
import { setDigestPrefs } from "@connect/db/home/digest";
import { summarise, type SummaryResult } from "@/lib/ai";
import { requireOrg } from "@/lib/session";
import { userTimezone } from "@/lib/tasks";
import { getTimePrefs } from "@/lib/time-prefs";

const SNOOZE = { "1h": 3600_000, "3h": 3 * 3600_000, tomorrow: 0 } as const;

/** Hide a "Needs you" item for a while. */
export async function snoozeAction(itemKey: string, howLong: keyof typeof SNOOZE) {
  const { user, org } = await requireOrg();
  let until = new Date(Date.now() + (SNOOZE[howLong] ?? 3600_000));
  if (howLong === "tomorrow") {
    until = new Date();
    until.setHours(until.getHours() + 18); // roughly the next working session, whatever the time zone
  }
  await withOrg(org.id, (tx) => snoozeItem(tx, org.id, user.id, itemKey, until));
  revalidatePath("/");
}

/** Home → Catch up ✕: hide a channel's card until it has newer messages. */
export async function dismissCatchUpAction(conversationId: string, lastMessageAt: number) {
  const { user, org } = await requireOrg();
  if (!/^[0-9a-f-]{36}$/i.test(conversationId) || !Number.isFinite(lastMessageAt)) return;
  await withOrg(org.id, (tx) => snoozeItem(tx, org.id, user.id, `catchup:${conversationId}:${Math.trunc(lastMessageAt)}`, new Date(Date.now() + 30 * 86400_000)));
  revalidatePath("/");
}

/** Home → This week: the week `offset` weeks from this one (from my week start, Mon or Sun), with my tasks per day. */
export async function weekAction(offset: number) {
  const { user, org, role } = await requireOrg();
  if (!(await isFeatureOn(getDb(), org.id, "tasks")) || role === "guest" || !(await permissionsOf(getDb(), org.id, user.id)).has("use_tasks")) return [];
  const { weekStart } = await getTimePrefs(user.id);
  const days = await withOrg(org.id, async (tx) => weekOf(tx, org.id, await viewerFor(tx, org.id, user.id, role), await userTimezone(tx, user.id), Number(offset) || 0, new Date(), weekStart));
  return days.map((d) => ({ start: d.start.toISOString(), count: d.count, tasks: d.tasks }));
}

/** "Mark read" on a followed thread from Home. */
export async function markThreadReadAction(rootId: string) {
  const { user, org } = await requireOrg();
  if (!/^[0-9a-f-]{36}$/i.test(rootId)) return;
  await withOrg(org.id, (tx) => markThreadRead(tx, rootId, user.id));
  revalidatePath("/");
}

/** Mark Activity items read: one id, a list, or (no ids) everything shown by a filter. */
export async function markNotificationsRead(ids: string[]) {
  const { user, org } = await requireOrg();
  const clean = ids.filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 200);
  if (!clean.length) return;
  await withOrg(org.id, (tx) =>
    tx
      .update(schema.notifications)
      .set({ readAt: new Date() })
      .where(and(eq(schema.notifications.userId, user.id), eq(schema.notifications.organizationId, org.id), isNull(schema.notifications.readAt), inArray(schema.notifications.id, clean))),
  );
  notificationsRead(user.id);
  revalidatePath("/activity");
}

/** AI catch-up for a channel or a thread. Off unless an admin switched on "AI catch-up summaries". */
export async function catchUpAction(conversationId: string, threadRootId?: string): Promise<SummaryResult> {
  const { user, org } = await requireOrg();
  if (!(await isFeatureOn(getDb(), org.id, "ai_summaries"))) return { ok: false, reason: "not_set_up", message: "AI summaries are switched off for this organisation. An admin can switch them on in Settings → Features." };
  const input = await withOrg(org.id, (tx) => messagesForSummary(tx, user.id, { conversationId, threadRootId }));
  if (!input) return { ok: false, reason: "failed", message: "Only channels you're in can be summarised (never direct messages)." };
  const result = await summarise(input, user.name?.split(" ")[0] || "the reader");
  // Who asked for what (no message text) — buyers ask where data is processed (R08, DPDP Act)
  if (result.ok) await audit(getDb(), { organizationId: org.id, actorUserId: user.id, action: "ai.summary", targetType: threadRootId ? "thread" : "conversation", targetId: threadRootId ?? conversationId, data: { messages: input.messages.length, model: result.model } });
  return result;
}

/** Home → Daily digest: switch it on/off and pick In app / Email. */
export async function setDigestAction(patch: { dailyDigest?: boolean; digestInApp?: boolean; digestEmail?: boolean }) {
  const { user, org } = await requireOrg();
  const clean: typeof patch = {};
  for (const k of ["dailyDigest", "digestInApp", "digestEmail"] as const) if (typeof patch[k] === "boolean") clean[k] = patch[k];
  await setDigestPrefs(getDb(), org.id, user.id, clean);
  revalidatePath("/");
}
