"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { audit, getDb, schema, withOrg } from "@connect/db";
import { addEvent, answerCall, assignLead, CALL_ANSWERS, CallError, canSeeLead, checkOwnText, claimTextFiles, customerFileNames, markFilesSent, TEXT_FILES, type LeadTextFile, closeCallAsAnswered, deleteLead, dropAiText, markLeadRead, getLeadForUpdate, leadLabel, markReplied, newEffects, ownTextSent, pauseAi, sendOwnText, setStatusFromConnect, startCall, syncFollowUpTask, TextError, type Effects, type Lead, type LeadSource } from "@connect/db/leads";
import { LEAD_STATUSES, type LeadStatus } from "@connect/db/schema";
import { runEffects } from "@/lib/effects";
import { requireLeads } from "@/lib/leads";
import { getFile } from "@/lib/storage";

type Result = { ok: true } | { ok: false; error: string };

/** Load the lead under the tenant guard and check this person may change it. */
async function withLead(leadId: string, needManage: boolean, fn: (args: { fx: Effects; lead: NonNullable<Awaited<ReturnType<typeof getLeadForUpdate>>>; ctx: Awaited<ReturnType<typeof requireLeads>>; tx: Parameters<Parameters<typeof withOrg>[1]>[0] }) => Promise<void>): Promise<Result> {
  const ctx = await requireLeads();
  const fx = newEffects();
  try {
    const result = await withOrg(ctx.org.id, async (tx) => {
      const lead = await getLeadForUpdate(tx, leadId);
      if (!lead || lead.deletedAt) return { ok: false as const, error: "Lead not found" };
      if (!canSeeLead(ctx.scope, lead)) return { ok: false as const, error: "Lead not found" }; // Lead access
      const mine = lead.assignedTo === ctx.user.id;
      if (needManage ? !ctx.canManage : !(ctx.canManage || mine)) return { ok: false as const, error: "Only the assigned person or a manager can change this lead" };
      await fn({ fx, lead, ctx, tx });
      return { ok: true as const };
    });
    if (result.ok) {
      await runEffects(fx);
      revalidatePath("/leads");
    }
    return result;
  } catch (e) {
    if (e instanceof CallError || e instanceof TextError) return { ok: false, error: e.message };
    return { ok: false, error: "Something went wrong — try again" };
  }
}

export async function assignLeadAction(leadId: string, userId: string | null): Promise<Result> {
  return withLead(leadId, true, async ({ fx, lead, ctx, tx }) => {
    if (userId) {
      const m = await tx.query.members.findFirst({ where: and(eq(schema.members.organizationId, ctx.org.id), eq(schema.members.userId, userId)) });
      if (!m || m.role === "guest" || m.deactivatedAt) throw new Error("not assignable");
      // Lead access: a manager limited to their team(s) can only hand leads to people in them
      if (ctx.scope.userIds !== null && !ctx.scope.userIds.includes(userId)) throw new Error("not assignable");
    }
    await assignLead(tx, fx, lead, userId, { userId: ctx.user.id, label: ctx.user.name || ctx.user.email, reason: "manual" });
  });
}

export async function updateLeadAction(leadId: string, input: { status?: string; note?: string; followUpAt?: string | null }): Promise<Result> {
  return withLead(leadId, false, async ({ fx, lead, ctx, tx }) => {
    const actor = { userId: ctx.user.id, label: ctx.user.name || ctx.user.email };
    let current = lead;
    // Working an unassigned lead makes it yours (QA 2026-12-09: Emily Ward stayed "Unassigned" after being contacted).
    const contacts = Boolean(input.status && input.status !== lead.status && input.status !== "new");
    if (contacts && !lead.assignedTo) current = await assignLead(tx, fx, current, actor.userId, { userId: actor.userId, label: actor.label, reason: "self" });
    if (input.status && input.status !== lead.status) {
      if (!LEAD_STATUSES.includes(input.status as LeadStatus)) throw new Error("bad status");
      if (input.status !== "new") current = await closeCallAsAnswered(tx, fx, current); // tap to call: a new status answers the call
      current = await setStatusFromConnect(tx, fx, current, input.status as LeadStatus, actor);
      if (input.status === "won" || input.status === "lost") await syncFollowUpTask(tx, fx, current.id, { id: actor.userId, label: actor.label });
      // Contacting the customer from Connect counts as the first reply.
      if (!current.firstReplyAt && lead.status === "new" && input.status !== "lost")
        current = await markReplied(tx, fx, current, { at: new Date(), by: actor.label, channel: "other", actorUserId: actor.userId, fromSite: false });
    }
    const note = input.note?.trim().slice(0, 4000);
    if (note) {
      await addEvent(tx, current, "note", { actorUserId: actor.userId, actorLabel: actor.label, data: { text: note } });
      fx.sync.push(current.id);
      fx.changed.push({ orgId: current.organizationId, leadId: current.id });
    }
    if (input.followUpAt !== undefined) {
      const at = input.followUpAt ? new Date(input.followUpAt) : null;
      if (at && Number.isNaN(at.getTime())) throw new Error("bad date");
      if ((at?.getTime() ?? null) !== (current.followUpAt?.getTime() ?? null)) {
        await tx.update(schema.leads).set({ followUpAt: at, followUpNotifiedAt: null }).where(eq(schema.leads.id, current.id));
        await addEvent(tx, current, "follow_up", { actorUserId: actor.userId, actorLabel: actor.label, data: { at: at?.toISOString() ?? null } });
        await syncFollowUpTask(tx, fx, current.id, { id: actor.userId, label: actor.label }); // the follow-up is also a task
        fx.sync.push(current.id);
        fx.changed.push({ orgId: current.organizationId, leadId: current.id });
      }
    }
  });
}

export async function logReplyAction(leadId: string, channel: "call" | "sms"): Promise<Result> {
  return withLead(leadId, false, async ({ fx, lead, ctx, tx }) => {
    const label = ctx.user.name || ctx.user.email;
    const base = lead.assignedTo ? lead : await assignLead(tx, fx, lead, ctx.user.id, { userId: ctx.user.id, label, reason: "self" });
    let current = await markReplied(tx, fx, await closeCallAsAnswered(tx, fx, base), { at: new Date(), by: label, channel, actorUserId: ctx.user.id, fromSite: false });
    if (current.status === "new") current = await setStatusFromConnect(tx, fx, current, "contacted", { userId: ctx.user.id, label });
  });
}

/** Owners and admins only. The website keeps its own copy. */
export async function deleteLeadAction(leadId: string): Promise<Result> {
  const ctx = await requireLeads();
  if (!ctx.isAdmin) return { ok: false, error: "Only an admin can delete a lead" };
  let gone: Lead | null = null;
  const r = await withLead(leadId, false, async ({ fx, lead, tx }) => {
    gone = await deleteLead(tx, fx, lead, { userId: ctx.user.id, label: ctx.user.name || ctx.user.email });
  });
  if (r.ok) await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "leads.deleted", targetType: "lead", targetId: leadId, data: { lead: leadLabel(gone!) } });
  return r;
}

/** Tap to call: "Call customer" (or "They called us") shows the number and starts the timer. */
export async function startCallAction(leadId: string, incoming = false): Promise<Result> {
  return withLead(leadId, false, async ({ fx, lead, ctx, tx }) => {
    await startCall(tx, fx, lead, { userId: ctx.user.id, label: ctx.user.name || ctx.user.email }, { incoming: incoming === true });
  });
}

/** Tap to call: still talking / spoke to them / no answer / wrong number. */
export async function answerCallAction(leadId: string, answer: string): Promise<Result> {
  const a = CALL_ANSWERS.find((x) => x === answer);
  if (!a) return { ok: false, error: "Unknown answer" };
  return withLead(leadId, false, async ({ fx, lead, ctx, tx }) => {
    await answerCall(tx, fx, lead, a, { userId: ctx.user.id, label: ctx.user.name || ctx.user.email });
  });
}

/** An agent texts the customer from JD Connect, from that website's own number. `sendId` stays the same on a second try. */
export async function sendTextAction(leadId: string, text: string, sendId: string, fileIds: string[] = []): Promise<Result> {
  if (!/^[0-9a-f-]{36}$/i.test(String(sendId))) return { ok: false, error: "Something went wrong — try again" };
  if (!Array.isArray(fileIds) || fileIds.length > TEXT_FILES.max || !fileIds.every((id) => /^[0-9a-f-]{36}$/i.test(String(id)))) return { ok: false, error: `Attach up to ${TEXT_FILES.max} files` };
  let ready: { text: string; source: LeadSource; lead: Lead; files: LeadTextFile[] } | null = null;
  let actor = { userId: "", label: "" };
  const checked = await withLead(leadId, false, async ({ lead, ctx, tx }) => {
    actor = { userId: ctx.user.id, label: ctx.user.name || ctx.user.email };
    const files = await claimTextFiles(tx, lead, fileIds, sendId);
    if (!files) throw new TextError("A file is no longer there. Attach it again.");
    if (files.reduce((n, f) => n + f.size, 0) > TEXT_FILES.bytes) throw new TextError("The files are too big for one text. Send them in two texts.");
    ready = { ...(await checkOwnText(tx, lead as Lead, String(text), new Date(), files.map((f) => f.name))), lead: lead as Lead, files };
    await dropAiText(tx, lead.id); // a person is answering
  });
  if (!checked.ok) return checked;
  const { source, lead, text: clean, files } = ready!;
  const names = customerFileNames(files);
  const read = await Promise.all(files.map(async (f, i) => ({ name: names[i]!, mime: f.mime, data: (await getFile(f.storageKey)).data.toString("base64") }))).catch(() => null);
  if (!read) return { ok: false, error: "A file is no longer there. Attach it again." };
  const sent = await sendOwnText(source, lead, { text: clean, sendId, files: read }, actor);
  if (!sent.ok) return sent;
  return withLead(leadId, false, async ({ fx, lead: l, tx }) => {
    if (files.length) await markFilesSent(tx, sendId, l.id);
    await ownTextSent(tx, fx, await closeCallAsAnswered(tx, fx, l), actor);
  });
}

/** Switch the AI off or on for one customer. */
export async function pauseAiAction(leadId: string, paused: boolean): Promise<Result> {
  return withLead(leadId, false, async ({ fx, lead, tx }) => pauseAi(tx, fx, lead as Lead, paused === true));
}

export async function setAvailabilityAction(status: "available" | "away"): Promise<Result> {
  const ctx = await requireLeads();
  await withOrg(ctx.org.id, async (tx) => {
    await tx
      .insert(schema.memberStatus)
      .values({ organizationId: ctx.org.id, userId: ctx.user.id, status })
      .onConflictDoUpdate({ target: [schema.memberStatus.organizationId, schema.memberStatus.userId], set: { status, updatedAt: new Date() } });
  });
  await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "member.availability", data: { status } });
  revalidatePath("/leads");
  return { ok: true };
}

/** Opening a lead marks it seen for you (the Leads icon counts only leads you haven't opened yet). */
export async function markLeadSeenAction(leadId: string): Promise<Result> {
  const ctx = await requireLeads();
  if (!/^[0-9a-f-]{36}$/i.test(String(leadId))) return { ok: false, error: "Lead not found" };
  await withOrg(ctx.org.id, async (tx) => {
    const lead = await tx.query.leads.findFirst({ where: eq(schema.leads.id, leadId), columns: { id: true, assignedTo: true, sourceId: true } });
    if (lead && canSeeLead(ctx.scope, lead)) await markLeadRead(tx, ctx.org.id, lead.id, ctx.user.id);
  });
  return { ok: true };
}
