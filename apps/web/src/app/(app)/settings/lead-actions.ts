"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { audit, getDb, isAdminRole, isFeatureOn, schema, withOrg } from "@connect/db";
import { getLeadSettings, hideNumbersInTasks, handleSiteEvent, newSecret, normalizePhone, testLeadPayload } from "@connect/db/leads";
import { AI_MODES, ASSIGNMENT_MODES, LEAD_KINDS } from "@connect/db/schema";
import { assertPublicUrl } from "@connect/shared/net";
import { runEffects } from "@/lib/effects";
import { requireOrg } from "@/lib/session";

type Result = { ok: true; message?: string } | { ok: false; error: string };

async function requireLeadAdmin() {
  const ctx = await requireOrg();
  if (!isAdminRole(ctx.role)) throw new Error("Only owners and admins can change lead settings");
  if (!(await isFeatureOn(getDb(), ctx.org.id, "leads"))) throw new Error("Leads is switched off for this organisation");
  return ctx;
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Site endpoint: https and a public address (the worker checks again on every send). Empty = no endpoint. */
async function syncUrlProblem(syncUrl: string): Promise<string | null> {
  if (!syncUrl) return null;
  if (!/^https:\/\/[^\s]+$/.test(syncUrl)) return "Site endpoint must start with https://";
  if (process.env.NODE_ENV !== "production") return null; // local testing may point at localhost
  try {
    await assertPublicUrl(new URL(syncUrl));
    return null;
  } catch {
    return "Site endpoint must be a public web address";
  }
}

export async function saveLeadSettings(form: FormData): Promise<Result> {
  const ctx = await requireLeadAdmin();
  const num = (k: string, min: number, max: number) => {
    const n = Number(form.get(k));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : null;
  };
  const shiftStart = String(form.get("shiftStart") ?? "");
  const shiftEnd = String(form.get("shiftEnd") ?? "");
  if (!HHMM.test(shiftStart) || !HHMM.test(shiftEnd)) return { ok: false, error: "Shift times must look like 20:00" };
  const days = form.getAll("shiftDays").map(Number).filter((d) => d >= 1 && d <= 7);
  const limit = num("replyLimitMinutes", 1, 240);
  if (!limit) return { ok: false, error: "Reply limit must be a number of minutes" };
  const repeat = num("repeatEveryMinutes", 0, 240);
  const timedKinds = form.getAll("timedKinds").map(String).filter((k) => LEAD_KINDS.includes(k as never));
  const alertIds = form.getAll("alertUserIds").map(String);
  const typed = String(form.get("aiTestPhones") ?? "").split(/[\n,;]/).map((x) => x.trim()).filter(Boolean).slice(0, 20);
  const bad = typed.find((x) => !normalizePhone(x));
  if (bad) return { ok: false, error: `“${bad.slice(0, 30)}” isn’t a phone number` };

  await withOrg(ctx.org.id, async (tx) => {
    const before = await getLeadSettings(tx, ctx.org.id);
    const tapToCall = form.get("tapToCall") === "on";
    if (tapToCall && !before.tapToCallSince) await hideNumbersInTasks(tx, ctx.org.id);
    const valid = alertIds.length
      ? (await tx.select({ id: schema.members.userId }).from(schema.members).where(and(eq(schema.members.organizationId, ctx.org.id), inArray(schema.members.userId, alertIds)))).map((r) => r.id)
      : [];
    await tx
      .update(schema.leadSettings)
      .set({
        shiftStart,
        shiftEnd,
        shiftDays: days.length ? days : [1, 2, 3, 4, 5, 6],
        replyLimitMinutes: limit,
        alertOwners: form.get("alertOwners") === "on",
        alertAssignee: form.get("alertAssignee") === "on",
        alertUserIds: valid,
        reassignOnMiss: form.get("reassignOnMiss") === "on",
        repeatEveryMinutes: repeat ? repeat : null,
        timedKinds,
        notifyAdminsOnNew: form.get("notifyAdminsOnNew") === "on",
        tapToCallSince: tapToCall ? (before.tapToCallSince ?? new Date()) : null,
        callTapSeconds: num("callTapSeconds", 10, 600) || before.callTapSeconds,
        callMinutes: num("callMinutes", 2, 60) || before.callMinutes,
        callExtendMinutes: num("callExtendMinutes", 2, 60) || before.callExtendMinutes,
        callAlertMinutes: num("callAlertMinutes", 5, 240) || before.callAlertMinutes,
        aiTextsSince: form.get("aiTexts") === "on" ? (before.aiTextsSince ?? new Date()) : null,
        aiWaitSeconds: num("aiWaitSeconds", 15, 900) || before.aiWaitSeconds,
        aiTestPhones: [...new Set(typed.map((x) => normalizePhone(x)!))],
        updatedAt: new Date(),
        updatedBy: ctx.user.id,
      })
      .where(eq(schema.leadSettings.organizationId, ctx.org.id));
  });
  await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "leads.settings_updated" });
  revalidatePath("/settings/leads");
  return { ok: true, message: "Saved. New leads use these settings; leads already waiting keep their current deadline." };
}

export async function saveSource(sourceId: string, form: FormData): Promise<Result> {
  const ctx = await requireLeadAdmin();
  const mode = String(form.get("assignmentMode"));
  if (!ASSIGNMENT_MODES.includes(mode as never)) return { ok: false, error: "Unknown assignment mode" };
  const syncUrl = String(form.get("syncUrl") ?? "").trim();
  const urlProblem = await syncUrlProblem(syncUrl);
  if (urlProblem) return { ok: false, error: urlProblem };
  const rotation = form.getAll("rotation").map(String);
  await withOrg(ctx.org.id, async (tx) => {
    const src = await tx.query.leadSources.findFirst({ where: eq(schema.leadSources.id, sourceId) });
    if (!src) throw new Error("not found");
    await tx
      .update(schema.leadSources)
      .set({ assignmentMode: mode as never, syncUrl: syncUrl || null, syncEnabled: form.get("syncEnabled") === "on" && Boolean(syncUrl), enabled: form.get("enabled") === "on" })
      .where(eq(schema.leadSources.id, sourceId));
    const valid = rotation.length
      ? (await tx.select({ id: schema.members.userId }).from(schema.members).where(and(eq(schema.members.organizationId, ctx.org.id), inArray(schema.members.userId, rotation)))).map((r) => r.id)
      : [];
    await tx.delete(schema.leadSourceMembers).where(eq(schema.leadSourceMembers.sourceId, sourceId));
    if (valid.length) await tx.insert(schema.leadSourceMembers).values(valid.map((userId) => ({ organizationId: ctx.org.id, sourceId, userId })));
  });
  await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "leads.source_updated", targetType: "lead_source", targetId: sourceId, data: { mode } });
  revalidatePath("/settings/lead-sources");
  return { ok: true, message: "Saved." };
}

// ---------- save-on-change controls on Settings → Lead sources (board LeadSources) ----------

async function sourceIn(orgId: string, sourceId: string) {
  return withOrg(orgId, (tx) => tx.query.leadSources.findFirst({ where: and(eq(schema.leadSources.id, sourceId), eq(schema.leadSources.organizationId, orgId)) }));
}

/** "Accept leads from this website" switch. */
export async function setSourceEnabled(sourceId: string, on: boolean): Promise<Result> {
  const ctx = await requireLeadAdmin();
  if (!(await sourceIn(ctx.org.id, sourceId))) return { ok: false, error: "Not found" };
  await withOrg(ctx.org.id, (tx) => tx.update(schema.leadSources).set({ enabled: on }).where(eq(schema.leadSources.id, sourceId)));
  await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "leads.source_updated", targetType: "lead_source", targetId: sourceId, data: { enabled: on } });
  revalidatePath("/settings/lead-sources");
  return { ok: true };
}

/** "Send status and notes to the site" switch — needs a site endpoint first. */
export async function setSourceSync(sourceId: string, on: boolean): Promise<Result> {
  const ctx = await requireLeadAdmin();
  const src = await sourceIn(ctx.org.id, sourceId);
  if (!src) return { ok: false, error: "Not found" };
  if (on && !src.syncUrl) return { ok: false, error: "Add the site endpoint first" };
  await withOrg(ctx.org.id, (tx) => tx.update(schema.leadSources).set({ syncEnabled: on }).where(eq(schema.leadSources.id, sourceId)));
  await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "leads.source_updated", targetType: "lead_source", targetId: sourceId, data: { syncEnabled: on } });
  revalidatePath("/settings/lead-sources");
  return { ok: true };
}

/** Round-robin / Manual segment. Same column as the old radio buttons (assignment_mode). */
export async function setSourceMode(sourceId: string, mode: string): Promise<Result> {
  const ctx = await requireLeadAdmin();
  if (!ASSIGNMENT_MODES.includes(mode as never)) return { ok: false, error: "Unknown assignment mode" };
  if (!(await sourceIn(ctx.org.id, sourceId))) return { ok: false, error: "Not found" };
  await withOrg(ctx.org.id, (tx) => tx.update(schema.leadSources).set({ assignmentMode: mode as never }).where(eq(schema.leadSources.id, sourceId)));
  await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "leads.source_updated", targetType: "lead_source", targetId: sourceId, data: { mode } });
  revalidatePath("/settings/lead-sources");
  return { ok: true };
}

/** AI texts for one website: Off / Test numbers only / On. */
export async function setSourceAi(sourceId: string, mode: string): Promise<Result> {
  const ctx = await requireLeadAdmin();
  const m = AI_MODES.find((x) => x === mode);
  if (!m) return { ok: false, error: "Unknown choice" };
  const src = await sourceIn(ctx.org.id, sourceId);
  if (!src) return { ok: false, error: "Not found" };
  if (m !== "off" && !src.syncUrl) return { ok: false, error: "Add the site endpoint first" };
  const raised = AI_MODES.indexOf(m) > AI_MODES.indexOf(src.aiMode);
  await withOrg(ctx.org.id, (tx) => tx.update(schema.leadSources).set({ aiMode: m, ...(raised ? { aiSince: new Date() } : {}) }).where(eq(schema.leadSources.id, sourceId)));
  await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "leads.source_updated", targetType: "lead_source", targetId: sourceId, data: { aiMode: m } });
  revalidatePath("/settings/lead-sources");
  return { ok: true };
}

/** The AI's name on one website (each website has a different one). */
export async function saveAiName(sourceId: string, form: FormData): Promise<Result> {
  const ctx = await requireLeadAdmin();
  const aiName = String(form.get("aiName") ?? "").trim();
  if (!/^\p{L}[\p{L} '-]{1,19}$/u.test(aiName)) return { ok: false, error: "Use a first name, like Mia" };
  if (!(await sourceIn(ctx.org.id, sourceId))) return { ok: false, error: "Not found" };
  const taken = await withOrg(ctx.org.id, async (tx) => {
    const all = await tx.query.leadSources.findMany({ where: eq(schema.leadSources.organizationId, ctx.org.id) });
    const same = all.find((s) => s.id !== sourceId && s.aiName.toLowerCase() === aiName.toLowerCase());
    if (!same) await tx.update(schema.leadSources).set({ aiName }).where(eq(schema.leadSources.id, sourceId));
    return same?.name;
  });
  if (taken) return { ok: false, error: `${taken} already uses that name` };
  await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "leads.source_updated", targetType: "lead_source", targetId: sourceId, data: { aiName } });
  revalidatePath("/settings/lead-sources");
  return { ok: true, message: "Saved." };
}

/** Tick / untick one person in a website's rotation. */
export async function setRotationMember(sourceId: string, userId: string, on: boolean): Promise<Result> {
  const ctx = await requireLeadAdmin();
  if (!(await sourceIn(ctx.org.id, sourceId))) return { ok: false, error: "Not found" };
  await withOrg(ctx.org.id, async (tx) => {
    const m = await tx.query.members.findFirst({ where: and(eq(schema.members.organizationId, ctx.org.id), eq(schema.members.userId, userId)) });
    if (!m) throw new Error("Not a member");
    if (on) await tx.insert(schema.leadSourceMembers).values({ organizationId: ctx.org.id, sourceId, userId }).onConflictDoNothing();
    else await tx.delete(schema.leadSourceMembers).where(and(eq(schema.leadSourceMembers.sourceId, sourceId), eq(schema.leadSourceMembers.userId, userId)));
  });
  await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "leads.source_updated", targetType: "lead_source", targetId: sourceId, data: { rotation: on ? "added" : "removed", userId } });
  revalidatePath("/settings/lead-sources");
  return { ok: true };
}

/** Site endpoint for sync back (a text field, so it keeps a Save button). */
export async function saveSyncUrl(sourceId: string, form: FormData): Promise<Result> {
  const ctx = await requireLeadAdmin();
  const syncUrl = String(form.get("syncUrl") ?? "").trim();
  const urlProblem = await syncUrlProblem(syncUrl);
  if (urlProblem) return { ok: false, error: urlProblem };
  if (!(await sourceIn(ctx.org.id, sourceId))) return { ok: false, error: "Not found" };
  await withOrg(ctx.org.id, (tx) =>
    tx.update(schema.leadSources).set({ syncUrl: syncUrl || null, ...(syncUrl ? {} : { syncEnabled: false }) }).where(eq(schema.leadSources.id, sourceId)),
  );
  await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "leads.source_updated", targetType: "lead_source", targetId: sourceId, data: { syncUrl: Boolean(syncUrl) } });
  revalidatePath("/settings/lead-sources");
  return { ok: true, message: syncUrl ? "Saved. Switch sync on when the website’s JD Connect update is live." : "Endpoint removed — sync is off." };
}

export async function regenerateSecret(sourceId: string): Promise<Result> {
  const ctx = await requireLeadAdmin();
  await withOrg(ctx.org.id, (tx) => tx.update(schema.leadSources).set({ secret: newSecret() }).where(eq(schema.leadSources.id, sourceId)));
  await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "leads.secret_regenerated", targetType: "lead_source", targetId: sourceId });
  revalidatePath("/settings/lead-sources");
  return { ok: true, message: "New secret created. Update CONNECT_LEAD_SECRET on the website, or it will stop sending leads." };
}

export async function revealSecret(sourceId: string): Promise<{ ok: true; secret: string } | { ok: false; error: string }> {
  const ctx = await requireLeadAdmin();
  const src = await withOrg(ctx.org.id, (tx) => tx.query.leadSources.findFirst({ where: eq(schema.leadSources.id, sourceId) }));
  if (!src) return { ok: false, error: "Not found" };
  await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "leads.secret_viewed", targetType: "lead_source", targetId: sourceId });
  return { ok: true, secret: src.secret };
}

export async function sendTestLead(sourceId: string): Promise<Result> {
  const ctx = await requireLeadAdmin();
  const src = await withOrg(ctx.org.id, (tx) => tx.query.leadSources.findFirst({ where: eq(schema.leadSources.id, sourceId) }));
  if (!src) return { ok: false, error: "Not found" };
  const r = await handleSiteEvent(getDb(), src, testLeadPayload(src), new Date(), { test: true });
  await runEffects(r.fx);
  revalidatePath("/leads");
  return r.status === 200 ? { ok: true, message: "Test lead created — it's in the Leads inbox marked “test”." } : { ok: false, error: String(r.body.error) };
}
