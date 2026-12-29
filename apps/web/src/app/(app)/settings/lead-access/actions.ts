"use server";

import { revalidatePath } from "next/cache";
import { and, count, desc, eq, isNull, notInArray, sql } from "drizzle-orm";
import { audit, getDb, isAdminRole, schema, withOrg } from "@connect/db";
import { deleteLeadAccessRule, LEAD_LEVEL_LABEL, leadScopeOf, leadScopeWhere, maskLead, saveLeadAccessRule, scopeFromRule, type LeadAccessInput, type LeadScope } from "@connect/db/leads";
import { memberAccess } from "@connect/db/people";
import { LEAD_ACCESS_LEVELS, type LeadAccessLevel } from "@connect/db/schema";
import { requireOrg } from "@/lib/session";

type R = { ok: true; message?: string } | { ok: false; error: string };

const ids = (v: unknown, max = 200) => (Array.isArray(v) ? [...new Set(v.map(String).filter((x) => x.length > 0 && x.length < 80))].slice(0, max) : []);

/** Who may change a rule: owners and admins; only owners can change rules that apply to admins. */
async function guard(subjectKind: string, subjectId: string) {
  const ctx = await requireOrg();
  if (!isAdminRole(ctx.role)) return { ctx, error: "Only owners and admins can change lead access" };
  if (!["role", "custom_role", "user"].includes(subjectKind)) return { ctx, error: "Unknown rule" };
  if (subjectKind === "role" && !["admin", "manager", "member"].includes(subjectId)) return { ctx, error: "Unknown role" };
  if (subjectKind === "role" && subjectId === "admin" && ctx.role !== "owner") return { ctx, error: "Only an owner can change what admins see" };
  if (subjectKind === "user") {
    const acc = await memberAccess(getDb(), ctx.org.id, subjectId);
    if (!acc) return { ctx, error: "That person isn't an active member" };
    if (acc.role === "owner") return { ctx, error: "Owners always see every lead" };
    if (acc.role === "admin" && ctx.role !== "owner") return { ctx, error: "Only an owner can change what an admin sees" };
    if (subjectId === ctx.user.id) return { ctx, error: "You can't change your own lead access" };
  }
  if (subjectKind === "custom_role") {
    const r = await withOrg(ctx.org.id, (tx) => tx.query.orgRoles.findFirst({ where: and(eq(schema.orgRoles.organizationId, ctx.org.id), eq(schema.orgRoles.id, subjectId)) }));
    if (!r) return { ctx, error: "Role not found" };
  }
  return { ctx, error: null };
}

function clean(input: Partial<LeadAccessInput>): LeadAccessInput {
  const level = (LEAD_ACCESS_LEVELS as readonly string[]).includes(String(input.level)) ? (input.level as LeadAccessLevel) : "own";
  return {
    subjectKind: input.subjectKind as LeadAccessInput["subjectKind"],
    subjectId: String(input.subjectId ?? ""),
    level,
    teamIds: level === "team" || level === "custom" ? ids(input.teamIds) : [],
    locationIds: level === "location" || level === "custom" ? ids(input.locationIds) : [],
    userIds: level === "custom" ? ids(input.userIds, 500) : [],
    sourceIds: level === "own" || level === "none" ? [] : ids(input.sourceIds),
    seeUnassigned: typeof input.seeUnassigned === "boolean" ? input.seeUnassigned : null,
    maskContact: Boolean(input.maskContact),
    canExport: typeof input.canExport === "boolean" ? input.canExport : null,
  };
}

export async function saveLeadAccessAction(input: Partial<LeadAccessInput>): Promise<R> {
  const rule = clean(input);
  const { ctx, error } = await guard(rule.subjectKind, rule.subjectId);
  if (error) return { ok: false, error };
  await withOrg(ctx.org.id, (tx) => saveLeadAccessRule(tx, ctx.org.id, ctx.user.id, rule));
  await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "leads.access_changed", targetType: rule.subjectKind, targetId: rule.subjectId, data: { level: rule.level, teams: rule.teamIds?.length, locations: rule.locationIds?.length, people: rule.userIds?.length, websites: rule.sourceIds?.length, unassigned: rule.seeUnassigned, maskContact: rule.maskContact, export: rule.canExport } });
  revalidatePath("/settings/lead-access");
  revalidatePath("/leads");
  return { ok: true, message: `Saved — ${LEAD_LEVEL_LABEL[rule.level]}` };
}

export async function resetLeadAccessAction(subjectKind: string, subjectId: string): Promise<R> {
  const { ctx, error } = await guard(subjectKind, subjectId);
  if (error) return { ok: false, error };
  await withOrg(ctx.org.id, (tx) => deleteLeadAccessRule(tx, ctx.org.id, subjectKind, subjectId));
  await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "leads.access_reset", targetType: subjectKind, targetId: subjectId });
  revalidatePath("/settings/lead-access");
  revalidatePath("/leads");
  return { ok: true, message: "Back to the default" };
}

export type PreviewResult =
  | { ok: true; level: string; from: LeadScope["from"]; total: number; open: number; unassigned: boolean; masked: boolean; canExport: boolean; people: number | null; websites: number | null; sample: { id: string; label: string; name: string | null; site: string; assignee: string | null; status: string; phone: string | null }[] }
  | { ok: false; error: string };

/**
 * "Preview as…": what this person would see — with their saved rule, or with `draft` (the rule being edited, not
 * saved yet). Owners and admins only; read-only.
 */
export async function previewLeadAccessAction(userId: string, draft?: Partial<LeadAccessInput> | null): Promise<PreviewResult> {
  const ctx = await requireOrg();
  if (!isAdminRole(ctx.role)) return { ok: false, error: "Only owners and admins can preview lead access" };
  const db = getDb();
  const acc = await memberAccess(db, ctx.org.id, String(userId));
  if (!acc) return { ok: false, error: "That person isn't an active member" };
  return withOrg(ctx.org.id, async (tx) => {
    let scope: LeadScope;
    if (draft && acc.role !== "owner") {
      const r = clean({ ...draft, subjectKind: "user", subjectId: userId });
      scope = await scopeFromRule(tx, ctx.org.id, userId, acc.role, acc.permissions, { level: r.level, teamIds: r.teamIds ?? [], locationIds: r.locationIds ?? [], userIds: r.userIds ?? [], sourceIds: r.sourceIds ?? [], seeUnassigned: r.seeUnassigned ?? null, maskContact: r.maskContact ?? false, canExport: r.canExport ?? null }, "user");
    } else scope = await leadScopeOf(tx, ctx.org.id, userId);
    const where = and(eq(schema.leads.organizationId, ctx.org.id), isNull(schema.leads.deletedAt), leadScopeWhere(scope));
    const [c] = await tx
      .select({ total: count(), open: sql<number>`count(*) filter (where ${notInArray(schema.leads.status, ["won", "lost"])})`.mapWith(Number) })
      .from(schema.leads)
      .where(where);
    const rows = await tx
      .select({ id: schema.leads.id, number: schema.leads.number, name: schema.leads.name, phone: schema.leads.phone, email: schema.leads.email, status: schema.leads.status, assignedTo: schema.leads.assignedTo, firstReplyAt: schema.leads.firstReplyAt, callBy: schema.leads.callBy, site: schema.leadSources.name, assignee: sql<string | null>`coalesce(nullif(${schema.users.name}, ''), ${schema.users.email})` })
      .from(schema.leads)
      .innerJoin(schema.leadSources, eq(schema.leadSources.id, schema.leads.sourceId))
      .leftJoin(schema.users, eq(schema.users.id, schema.leads.assignedTo))
      .where(where)
      .orderBy(desc(schema.leads.receivedAt))
      .limit(8);
    return {
      ok: true as const,
      level: LEAD_LEVEL_LABEL[scope.level],
      from: scope.from,
      total: c?.total ?? 0,
      open: c?.open ?? 0,
      unassigned: scope.unassigned,
      masked: scope.maskContact,
      canExport: scope.canExport,
      people: scope.userIds ? scope.userIds.length : null,
      websites: scope.sourceIds ? scope.sourceIds.length : null,
      sample: rows.map((r) => maskLead(scope, r)).map((r) => ({ id: r.id, label: `LD-${r.number}`, name: r.name, site: r.site, assignee: r.assignee, status: r.status, phone: r.phone })),
    };
  });
}
