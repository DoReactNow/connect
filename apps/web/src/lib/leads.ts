import "server-only";
import { redirect } from "next/navigation";
import { and, asc, desc, eq, ilike, inArray, isNull, lt, ne, notInArray, or, sql, type SQL } from "drizzle-orm";
import { getDb, isAdminRole, isFeatureOn, schema, withOrg, type Tx } from "@connect/db";
import { getLeadSettings, isOnShift } from "@connect/db/leads";
import { permissionsOf } from "@connect/db/people";
import { requireOrg } from "./session";
import { fmtDateTime, type Clock } from "./time-format";

export const VIEWS = ["open", "unassigned", "late", "mine", "won", "all"] as const;
export type LeadView = (typeof VIEWS)[number];
export const VIEW_LABEL: Record<LeadView, string> = { open: "All open", unassigned: "Unassigned", late: "Past time limit", mine: "Mine", won: "Won", all: "Everything" };

export const KIND_LABEL: Record<string, string> = {
  quote: "Quote",
  order_request: "Order request",
  checkout: "Checkout",
  abandoned_checkout: "Abandoned checkout",
  price_text: "Text me the price",
  inbound_text: "Text message",
  other: "Other",
};
export const STATUS_LABEL: Record<string, string> = { new: "New", contacted: "Contacted", quoted: "Quoted", won: "Won", lost: "Lost" };

/**
 * Signed in, Leads switched on for this org, not a guest. Custom roles (R2-5): "Assign leads" = canManage,
 * "See all leads" = sees every lead (otherwise onlyUserId = only their own). Built-in: owners/admins/managers have both.
 */
export async function requireLeads() {
  const ctx = await requireOrg();
  if (ctx.role === "guest" || !(await isFeatureOn(getDb(), ctx.org.id, "leads"))) redirect("/");
  const perms = await permissionsOf(getDb(), ctx.org.id, ctx.user.id);
  return { ...ctx, canManage: perms.has("assign_leads"), onlyUserId: perms.has("see_all_leads") ? undefined : ctx.user.id, isAdmin: isAdminRole(ctx.role) };
}

const open = () => and(isNull(schema.leads.deletedAt), notInArray(schema.leads.status, ["won", "lost"]));

function viewFilter(view: LeadView, userId: string, now: Date): SQL | undefined {
  switch (view) {
    case "open":
      return open();
    case "unassigned":
      return and(open(), isNull(schema.leads.assignedTo));
    case "late":
      return and(open(), eq(schema.leads.timed, true), isNull(schema.leads.firstReplyAt), lt(schema.leads.replyDueAt, now));
    case "mine":
      return and(open(), eq(schema.leads.assignedTo, userId));
    case "won":
      return and(isNull(schema.leads.deletedAt), eq(schema.leads.status, "won"));
    case "all":
      return isNull(schema.leads.deletedAt);
  }
}

/**
 * Who sees which leads: owners, admins and managers see every lead; members (agents) only leads assigned to them.
 * `onlyUserId` is set for members.
 */
export const visibleTo = (onlyUserId?: string) => (onlyUserId ? eq(schema.leads.assignedTo, onlyUserId) : undefined);

export async function leadCounts(tx: Tx, userId: string, onlyUserId?: string, now = new Date()) {
  const count = (f: SQL | undefined) => sql<number>`count(*) filter (where ${f})`.mapWith(Number);
  const [r] = await tx
    .select({
      open: count(viewFilter("open", userId, now)),
      unassigned: count(viewFilter("unassigned", userId, now)),
      late: count(viewFilter("late", userId, now)),
      mine: count(viewFilter("mine", userId, now)),
      won: count(viewFilter("won", userId, now)),
    })
    .from(schema.leads)
    .where(visibleTo(onlyUserId));
  return r!;
}

export async function listLeads(tx: Tx, opts: { view: LeadView; userId: string; onlyUserId?: string; sourceId?: string; q?: string }) {
  const now = new Date();
  const conds: (SQL | undefined)[] = [viewFilter(opts.view, opts.userId, now), visibleTo(opts.onlyUserId)];
  if (opts.sourceId) conds.push(eq(schema.leads.sourceId, opts.sourceId));
  if (opts.q?.trim()) {
    const q = `%${opts.q.trim().replace(/[%_]/g, "")}%`;
    conds.push(or(ilike(schema.leads.name, q), ilike(schema.leads.phone, q), ilike(schema.leads.email, q), ilike(schema.leads.vehicle, q), ilike(schema.leads.ref, q)));
  }
  return tx
    .select({
      id: schema.leads.id,
      number: schema.leads.number,
      name: schema.leads.name,
      state: schema.leads.state,
      partType: schema.leads.partType,
      vehicle: schema.leads.vehicle,
      kind: schema.leads.kind,
      status: schema.leads.status,
      timed: schema.leads.timed,
      receivedAt: schema.leads.receivedAt,
      replyDueAt: schema.leads.replyDueAt,
      firstReplyAt: schema.leads.firstReplyAt,
      test: schema.leads.test,
      sourceShort: schema.leadSources.short,
      assignee: sql<string | null>`coalesce(nullif(${schema.users.name}, ''), ${schema.users.email})`,
      assigneeId: schema.leads.assignedTo,
    })
    .from(schema.leads)
    .innerJoin(schema.leadSources, eq(schema.leadSources.id, schema.leads.sourceId))
    .leftJoin(schema.users, eq(schema.users.id, schema.leads.assignedTo))
    .where(and(...conds))
    .orderBy(desc(schema.leads.receivedAt))
    .limit(150);
}
export type LeadRow = Awaited<ReturnType<typeof listLeads>>[number];

export async function getLeadDetail(tx: Tx, id: string, onlyUserId?: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const lead = await tx.query.leads.findFirst({ where: eq(schema.leads.id, id) });
  if (!lead || (onlyUserId && lead.assignedTo !== onlyUserId)) return null;
  const source = await tx.query.leadSources.findFirst({ where: eq(schema.leadSources.id, lead.sourceId) });
  const events = await tx
    .select({ id: schema.leadEvents.id, type: schema.leadEvents.type, data: schema.leadEvents.data, at: schema.leadEvents.createdAt, actor: schema.leadEvents.actorLabel, actorName: sql<string | null>`nullif(${schema.users.name}, '')` })
    .from(schema.leadEvents)
    .leftJoin(schema.users, eq(schema.users.id, schema.leadEvents.actorUserId))
    .where(eq(schema.leadEvents.leadId, lead.id))
    .orderBy(asc(schema.leadEvents.createdAt));
  const related = lead.phone || lead.email
    ? await tx
        .select({ id: schema.leads.id, number: schema.leads.number, status: schema.leads.status, receivedAt: schema.leads.receivedAt })
        .from(schema.leads)
        .where(and(ne(schema.leads.id, lead.id), isNull(schema.leads.deletedAt), visibleTo(onlyUserId), or(lead.phone ? eq(schema.leads.phone, lead.phone) : undefined, lead.email ? eq(schema.leads.email, lead.email) : undefined)))
        .orderBy(desc(schema.leads.receivedAt))
        .limit(5)
    : [];
  return { lead, source: source!, events, related };
}

/** Members who can be assigned leads (not guests), with availability. */
export async function assignableMembers(tx: Tx, orgId: string) {
  return tx
    .select({ userId: schema.members.userId, name: schema.users.name, email: schema.users.email, role: schema.members.role, status: schema.memberStatus.status })
    .from(schema.members)
    .innerJoin(schema.users, eq(schema.users.id, schema.members.userId))
    .leftJoin(schema.memberStatus, and(eq(schema.memberStatus.userId, schema.members.userId), eq(schema.memberStatus.organizationId, schema.members.organizationId)))
    .where(and(eq(schema.members.organizationId, orgId), ne(schema.members.role, "guest"), isNull(schema.members.deactivatedAt)))
    .orderBy(asc(schema.users.name));
}

export async function shiftInfo(tx: Tx, orgId: string) {
  const settings = await getLeadSettings(tx, orgId);
  return { settings, onShift: isOnShift(settings) };
}

/** Lead times, in the viewer's Clock (Settings → Appearance): "3:05 PM" / "15:05". */
export function fmtTime(d: Date | string, tz: string, withDay = false, clock: Clock = "12h", locale = "en-US") {
  return fmtDateTime(d, clock, withDay ? { weekday: "short", month: "short", day: "numeric" } : {}, tz, locale.startsWith("en") ? "en-US" : locale);
}

export { withOrg, inArray };
