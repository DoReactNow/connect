"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { audit, getDb, isFeatureOn, schema, withOrg } from "@connect/db";
import { markThreadRead, messagesForSummary, snoozeItem } from "@connect/db/home";
import { setDigestPrefs } from "@connect/db/home/digest";
import { summarise, type SummaryResult } from "@/lib/ai";
import { requireOrg } from "@/lib/session";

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
