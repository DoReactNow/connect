"use server";

import { eq } from "drizzle-orm";
import { schema } from "@connect/db";
import { ChatError, type ChatEffects } from "@connect/db/chat";
import { clearOutOfOffice, expiryFor, isClearAfter, isStatusKind, myStatus, publicStatus, setOutOfOffice, type ClearAfter, type StatusKind } from "@connect/db/people";
import { RealtimeEvent, rooms, type CustomStatusPayload } from "@connect/shared";
import type { Tx } from "@connect/db";
import { chatAction } from "@/lib/chat";

/** Tell everyone my status changed: the org sees the public version (Invisible → Available); my own devices see the real one. */
async function emitStatus(tx: Tx, fx: ChatEffects, orgId: string, userId: string) {
  const e = await myStatus(tx, orgId, userId);
  const payload = (s: typeof e): CustomStatusPayload => ({ status: s.status, text: s.text, emoji: s.emoji, expiresAt: s.expiresAt, oooUntil: s.oooUntil, oooLabel: s.oooLabel });
  fx.emits.push({ rooms: [rooms.org(orgId)], event: RealtimeEvent.PresenceUpdate, payload: { userId, custom: payload(publicStatus(e)) } });
  if (e.status === "invisible") fx.emits.push({ rooms: [rooms.user(userId)], event: RealtimeEvent.PresenceUpdate, payload: { userId, custom: payload(e) } });
  return e;
}

export type StatusInput = {
  status: StatusKind;
  text?: string | null;
  emoji?: string | null;
  /** "30m" | "1h" | "4h" | "today" | "week" | "never" — ends the whole status (back to Available). */
  clearAfter?: ClearAfter | null;
  /** Older phones: minutes until it clears (null/0 = never). */
  expiresInMinutes?: number | null;
};

/** Availability (Available / Away / Busy / Do not disturb / Invisible) + custom status + "Clear after" (R2-3). */
export async function setStatusAction(input: StatusInput) {
  return chatAction(async ({ tx, fx, ctx }) => {
    if (!isStatusKind(input?.status)) throw new ChatError("Unknown status");
    const text = input.text?.trim().slice(0, 80) || null;
    const prefs = await tx.query.userPrefs.findFirst({ where: eq(schema.userPrefs.userId, ctx.user.id), columns: { timezone: true, weekStart: true } });
    let expires: Date | null = null;
    if (isClearAfter(input.clearAfter)) expires = expiryFor(input.clearAfter, prefs?.timezone ?? "Asia/Kolkata", new Date(), prefs?.weekStart === "sun" ? "sun" : "mon");
    else if (input.expiresInMinutes) expires = new Date(Date.now() + Math.min(Number(input.expiresInMinutes), 60 * 24 * 14) * 60000);
    // Nothing to clear: plain Available without a custom status
    if (input.status === "available" && !text) expires = null;
    const values = { status: input.status, statusText: text, statusEmoji: text ? input.emoji?.slice(0, 8) || null : null, statusExpiresAt: expires, updatedAt: new Date() };
    await tx
      .insert(schema.memberStatus)
      .values({ organizationId: ctx.org.id, userId: ctx.user.id, ...values })
      .onConflictDoUpdate({ target: [schema.memberStatus.organizationId, schema.memberStatus.userId], set: values });
    const e = await emitStatus(tx, fx, ctx.org.id, ctx.user.id);
    return { status: e.status, expiresAt: e.expiresAt };
  });
}

/** Out of office until a date (YYYY-MM-DD, my time zone) with an optional auto-reply for direct messages. */
export async function setOutOfOfficeAction(input: { until: string; message?: string | null }) {
  return chatAction(async ({ tx, fx, ctx }) => {
    const tz = (await tx.query.userPrefs.findFirst({ where: eq(schema.userPrefs.userId, ctx.user.id), columns: { timezone: true } }))?.timezone ?? "Asia/Kolkata";
    let r;
    try {
      r = await setOutOfOffice(tx, ctx.org.id, ctx.user.id, { until: String(input?.until ?? ""), message: input?.message ?? null }, tz);
    } catch (e) {
      throw new ChatError(e instanceof Error ? e.message : "Couldn't set out of office");
    }
    await emitStatus(tx, fx, ctx.org.id, ctx.user.id);
    return { until: r.until.toISOString(), label: r.label };
  });
}

export async function clearOutOfOfficeAction() {
  return chatAction(async ({ tx, fx, ctx }) => {
    await clearOutOfOffice(tx, ctx.org.id, ctx.user.id);
    await emitStatus(tx, fx, ctx.org.id, ctx.user.id);
  });
}

/** My own status, as I see it (for the status menu after a change). */
export async function myStatusAction() {
  return chatAction(({ tx, ctx }) => myStatus(tx, ctx.org.id, ctx.user.id));
}
