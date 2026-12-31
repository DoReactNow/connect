import "server-only";
import { redirect } from "next/navigation";
import { and, asc, desc, eq, ilike, inArray, isNull, lt, ne, notInArray, or, sql, type SQL } from "drizzle-orm";
import { getDb, isAdminRole, isFeatureOn, schema, withOrg, type Tx } from "@connect/db";
import { canSeeLead, getLeadSettings, isOnShift, leadScopeOf, leadScopeWhere, lastMessageAt, leadsNeedingYou, unreadText, hidePhonesIn, maskLead, maskLeadNames, textsInfo, type Lead, type LeadScope } from "@connect/db/leads";
import { requireOrg } from "./session";
import { fmtDateTime, type Clock } from "./time-format";

export const VIEWS = ["unread", "new", "open", "unassigned", "late", "mine", "won", "all"] as const;
export type LeadView = (typeof VIEWS)[number];
export const VIEW_LABEL: Record<LeadView, string> = { unread: "Unread texts", new: "New for you", open: "All open", unassigned: "Unassigned", late: "Past time limit", mine: "Mine", won: "Won", all: "Everything" };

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
 * Signed in, Leads switched on for this org, not a guest, and Lead access isn't "No access". `scope` = which leads
 * this person may see (Settings → Lead access, packages/db/src/leads/access.ts). canManage = "Assign leads".
 */
export async function requireLeads() {
  const ctx = await requireOrg();
  if (ctx.role === "guest" || !(await isFeatureOn(getDb(), ctx.org.id, "leads"))) redirect("/");
  const scope = await leadScopeOf(getDb(), ctx.org.id, ctx.user.id);
  if (scope.level === "none") redirect("/");
  return { ...ctx, scope, canManage: scope.canAssign, isAdmin: isAdminRole(ctx.role) };
}

const open = () => and(isNull(schema.leads.deletedAt), notInArray(schema.leads.status, ["won", "lost"]));

function viewFilter(view: LeadView, userId: string, now: Date, scope?: LeadScope): SQL | undefined {
  switch (view) {
    case "unread": // customers whose newest text you haven't read, whoever the lead is with (also won and lost ones)
      return unreadText(userId);
    case "new": // the leads behind the number on the Leads icon (not opened by you yet)
      return scope ? leadsNeedingYou(userId, scope) : sql`false`;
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

/** Which leads this person may see (Lead access). */
export const visibleTo = (scope: LeadScope) => leadScopeWhere(scope);

/** Inbox / dashboard / export filters (each list only offers values the viewer may see). */
export type LeadFilters = { sourceId?: string; teamId?: string; locationId?: string; agentId?: string; status?: string; state?: string; from?: string; to?: string; q?: string };

/** Turn the filters into SQL. Dates are YYYY-MM-DD in the lead time zone (from = start of day, to = end of day). */
export function filterWhere(f: LeadFilters, tz = "Asia/Kolkata"): SQL[] {
  const L = schema.leads;
  const out: SQL[] = [];
  const uuid = (s?: string) => (s && /^[0-9a-f-]{36}$/i.test(s) ? s : undefined);
  if (f.sourceId) out.push(eq(L.sourceId, f.sourceId));
  if (uuid(f.teamId)) out.push(sql`${L.assignedTo} in (select tm.user_id from team_members tm where tm.team_id = ${f.teamId})`);
  if (uuid(f.locationId))
    out.push(sql`${L.assignedTo} in (select mp.user_id from member_profiles mp where mp.location_id = ${f.locationId} union select tm.user_id from team_members tm join teams t on t.id = tm.team_id where t.location_id = ${f.locationId})`);
  if (f.agentId === "none") out.push(isNull(L.assignedTo));
  else if (f.agentId) out.push(eq(L.assignedTo, f.agentId));
  if (f.status && (["new", "contacted", "quoted", "won", "lost"] as const).includes(f.status as "new")) out.push(eq(L.status, f.status as "new"));
  if (f.state && /^[A-Za-z]{2}$/.test(f.state)) out.push(sql`upper(${L.state}) = ${f.state.toUpperCase()}`);
  const day = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : undefined);
  if (day(f.from)) out.push(sql`${L.receivedAt} >= (${day(f.from)}::date::timestamp at time zone ${tz})`);
  if (day(f.to)) out.push(sql`${L.receivedAt} < ((${day(f.to)}::date + 1)::timestamp at time zone ${tz})`);
  if (f.q?.trim()) {
    const q = `%${f.q.trim().replace(/[%_]/g, "")}%`;
    const n = Number(f.q.trim().replace(/^LD-/i, ""));
    out.push(or(ilike(L.name, q), ilike(L.phone, q), ilike(L.email, q), ilike(L.vehicle, q), ilike(L.ref, q), Number.isInteger(n) && n > 0 ? eq(L.number, n) : undefined)!);
  }
  return out;
}

export async function leadCounts(tx: Tx, userId: string, scope: LeadScope, now = new Date(), filters: LeadFilters = {}) {
  const count = (f: SQL | undefined) => sql<number>`count(*) filter (where ${f})`.mapWith(Number);
  const [r] = await tx
    .select({
      unread: count(viewFilter("unread", userId, now)),
      new: count(viewFilter("new", userId, now, scope)),
      open: count(viewFilter("open", userId, now)),
      unassigned: count(viewFilter("unassigned", userId, now)),
      late: count(viewFilter("late", userId, now)),
      mine: count(viewFilter("mine", userId, now)),
      won: count(viewFilter("won", userId, now)),
    })
    .from(schema.leads)
    .where(and(visibleTo(scope), ...filterWhere({ ...filters, status: undefined })));
  return r!;
}

export async function listLeads(tx: Tx, opts: { view: LeadView; userId: string; scope: LeadScope; filters?: LeadFilters; limit?: number }) {
  const now = new Date();
  const conds: (SQL | undefined)[] = [viewFilter(opts.view, opts.userId, now, opts.scope), visibleTo(opts.scope), ...filterWhere(opts.filters ?? {})];
  const rows = await tx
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
      callBy: schema.leads.callBy,
      callDueAt: schema.leads.callDueAt, // tap to call: set while a call needs an answer
      test: schema.leads.test,
      sourceShort: schema.leadSources.short,
      assignee: sql<string | null>`coalesce(nullif(${schema.users.name}, ''), ${schema.users.email})`,
      assigneeId: schema.leads.assignedTo,
      // Not opened by you yet and still needs you → highlighted in the list and counted on the Leads icon
      unread: sql<boolean>`(${leadsNeedingYou(opts.userId, opts.scope)} or ${unreadText(opts.userId)})`.mapWith(Boolean),
      newText: sql<boolean>`(${unreadText(opts.userId)})`.mapWith(Boolean), // the customer texted and you haven't read it
      lastMessageAt: lastMessageAt(),
    })
    .from(schema.leads)
    .innerJoin(schema.leadSources, eq(schema.leadSources.id, schema.leads.sourceId))
    .leftJoin(schema.users, eq(schema.users.id, schema.leads.assignedTo))
    .where(and(...conds))
    .orderBy(desc(lastMessageAt()), desc(schema.leads.receivedAt)) // like a chat list: the latest text on top (Amit, 2026-12-31)
    .limit(opts.limit ?? 300);
  return maskLeadNames(opts.scope, rows);
}
export type LeadRow = Awaited<ReturnType<typeof listLeads>>[number];

export async function getLeadDetail(tx: Tx, id: string, scope: LeadScope) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const raw = await tx.query.leads.findFirst({ where: eq(schema.leads.id, id) });
  if (!raw || raw.deletedAt || !canSeeLead(scope, raw)) return null;
  const lead = maskLead(scope, raw); // Lead access: phone/email hidden until it's theirs, when switched on
  const source = await tx.query.leadSources.findFirst({ where: eq(schema.leadSources.id, lead.sourceId) });
  const events = await tx
    .select({ id: schema.leadEvents.id, type: schema.leadEvents.type, data: schema.leadEvents.data, at: schema.leadEvents.createdAt, actor: schema.leadEvents.actorLabel, actorName: sql<string | null>`nullif(${schema.users.name}, '')` })
    .from(schema.leadEvents)
    .leftJoin(schema.users, eq(schema.users.id, schema.leadEvents.actorUserId))
    .where(eq(schema.leadEvents.leadId, lead.id))
    .orderBy(asc(schema.leadEvents.createdAt));
  const related = raw.phone || raw.email
    ? await tx
        .select({ id: schema.leads.id, number: schema.leads.number, status: schema.leads.status, receivedAt: schema.leads.receivedAt })
        .from(schema.leads)
        .where(and(ne(schema.leads.id, lead.id), isNull(schema.leads.deletedAt), visibleTo(scope), or(raw.phone ? eq(schema.leads.phone, raw.phone) : undefined, raw.email ? eq(schema.leads.email, raw.email) : undefined)))
        .orderBy(desc(schema.leads.receivedAt))
        .limit(5)
    : [];
  const settings = await getLeadSettings(tx, raw.organizationId);
  const waiting = !raw.firstReplyAt && raw.status !== "won" && raw.status !== "lost";
  // Tap to call: what the call panel needs (web + phone app). null = switched off, or the customer already has a reply
  const call =
    settings.tapToCallSince && (waiting || raw.callDueAt)
      ? {
          waitingSince: raw.assignedAt && raw.assignedAt > raw.receivedAt ? raw.assignedAt : raw.receivedAt,
          tapSeconds: settings.callTapSeconds,
          extendMinutes: settings.callExtendMinutes,
          startedAt: raw.callStartedAt,
          dueAt: raw.callDueAt, // set while the call needs an answer
          outcome: raw.callOutcome,
          by: raw.callBy ? await tx.query.users.findFirst({ where: eq(schema.users.id, raw.callBy), columns: { name: true, email: true } }).then((u) => (u ? u.name || u.email : null)) : null,
          mine: raw.callBy === scope.userId,
          hidden: Boolean(lead.tapHidden),
        }
      : null;
  const texts = await textsInfo(tx, raw as Lead, source!);
  if (texts && lead.tapHidden) texts.handOff = hidePhonesIn(texts.handOff);
  return { lead, source: source!, events: lead.tapHidden ? hidePhonesIn(events) : events, related, call, texts };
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

/**
 * Filter choices for this viewer (Lead access): only websites, teams, locations and people whose leads they can
 * see, and the US states of those leads.
 */
export async function filterOptions(tx: Tx, orgId: string, scope: LeadScope) {
  const sources = await tx.select({ id: schema.leadSources.id, name: schema.leadSources.name, short: schema.leadSources.short }).from(schema.leadSources).where(eq(schema.leadSources.organizationId, orgId)).orderBy(asc(schema.leadSources.name));
  const people = await assignableMembers(tx, orgId);
  const seeable = scope.userIds === null ? people : people.filter((p) => scope.userIds!.includes(p.userId));
  const ids = new Set(seeable.map((p) => p.userId));
  const tm = await tx.select({ teamId: schema.teamMembers.teamId, userId: schema.teamMembers.userId }).from(schema.teamMembers).where(eq(schema.teamMembers.organizationId, orgId));
  const teams = (await tx.select({ id: schema.teams.id, name: schema.teams.name, locationId: schema.teams.locationId }).from(schema.teams).where(eq(schema.teams.organizationId, orgId)).orderBy(asc(schema.teams.name)))
    .filter((t) => tm.some((m) => m.teamId === t.id && ids.has(m.userId)));
  const profiles = await tx.select({ userId: schema.memberProfiles.userId, locationId: schema.memberProfiles.locationId }).from(schema.memberProfiles).where(eq(schema.memberProfiles.organizationId, orgId));
  const locations = (await tx.select({ id: schema.locations.id, name: schema.locations.name }).from(schema.locations).where(eq(schema.locations.organizationId, orgId)).orderBy(asc(schema.locations.name)))
    .filter((l) => profiles.some((p) => p.locationId === l.id && ids.has(p.userId)) || teams.some((t) => t.locationId === l.id));
  const states = await tx
    .selectDistinct({ s: sql<string>`upper(${schema.leads.state})` })
    .from(schema.leads)
    .where(and(visibleTo(scope), isNull(schema.leads.deletedAt), sql`${schema.leads.state} ~ '^[A-Za-z]{2}$'`))
    .orderBy(sql`upper(${schema.leads.state})`);
  return {
    sources: scope.sourceIds ? sources.filter((s) => scope.sourceIds!.includes(s.id)) : sources,
    teams: teams.map(({ id, name }) => ({ id, name })),
    locations,
    agents: seeable.map((p) => ({ id: p.userId, name: p.name || p.email })),
    states: states.map((r) => r.s),
    canSeeUnassigned: scope.unassigned,
  };
}

/** Lead filters from the address bar (?source=&team=&loc=&agent=&status=&st=&from=&to=&q=). */
export function filtersFrom(sp: Record<string, string | undefined>): LeadFilters {
  return { sourceId: sp.source, teamId: sp.team, locationId: sp.loc, agentId: sp.agent, status: sp.status, state: sp.st, from: sp.from, to: sp.to, q: sp.q };
}

/** List time: today → "7:17 AM"; this year → "Mon 23 Nov"; older → "23 Nov 2025" (QA round 3, bug 6). */
export function fmtListTime(d: Date, tz: string, clock: Clock = "12h", locale = "en-US", now = new Date()) {
  const day = (x: Date) => x.toLocaleDateString("en-CA", { timeZone: tz });
  if (day(d) === day(now)) return fmtTime(d, tz, false, clock, locale);
  const y = (x: Date) => x.toLocaleDateString("en-CA", { timeZone: tz, year: "numeric" });
  const loc = locale.startsWith("en") ? "en-GB" : locale;
  return d.toLocaleDateString(loc, y(d) === y(now) ? { timeZone: tz, weekday: "short", day: "numeric", month: "short" } : { timeZone: tz, day: "numeric", month: "short", year: "numeric" });
}

export { withOrg, inArray };
