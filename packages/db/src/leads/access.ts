/**
 * Lead access (2026-11-26): who sees which leads. Settings → Lead access stores rules in lead_access_rules
 * (per person, per custom role, or per built-in role); this file turns them into a LeadScope that every place
 * showing leads applies — inbox, counts, lead page, phone app, search, dashboard, export, alerts, API keys, MCP.
 *
 * Order: a person's own rule → their custom role's rule → their built-in role's rule → built-in default.
 * Defaults: owner + admin = all leads; manager = their teams' leads; member = own leads; guest = none.
 * A custom role that grants "See all leads" defaults to all. Owners always see everything (can't be limited).
 * Everyone always sees leads assigned to themselves (unless their level is "No access").
 * A lead moved to someone else disappears for the first person at once (visibility follows the assignee).
 */
import { and, eq, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import * as schema from "../schema/index";
import type { Db, Tx } from "../index";
import { BUILTIN_PERMISSIONS, memberAccess } from "../people/permissions";
import type { Role } from "../roles";
import type { LeadAccessLevel } from "../schema/leads";

type DbLike = Db | Tx;
export type LeadAccessRule = typeof schema.leadAccessRules.$inferSelect;

export type LeadScope = {
  userId: string;
  role: string;
  level: LeadAccessLevel;
  /** Assignees whose leads are visible (always includes the person). null = anyone. */
  userIds: string[] | null;
  /** Websites (lead source ids) visible beyond their own leads. null = every website. */
  sourceIds: string[] | null;
  unassigned: boolean;
  maskContact: boolean;
  /** Tap to call is on and this person must tap before seeing a new customer's number (everyone but owners and admins). */
  tapToCall: boolean;
  canExport: boolean;
  canAssign: boolean;
  /** Where the rule came from — shown in Settings → Lead access and "Preview as…". */
  from: "owner" | "default" | "role" | "custom_role" | "user";
};

export const LEAD_LEVEL_LABEL: Record<LeadAccessLevel, string> = {
  none: "No access",
  own: "Own leads",
  team: "Team leads",
  location: "Location leads",
  custom: "Custom",
  all: "All leads",
};

export const LEAD_LEVEL_DESC: Record<LeadAccessLevel, string> = {
  none: "Leads tab hidden",
  own: "Only leads assigned to them",
  team: "Leads of everyone in their team(s)",
  location: "Leads of everyone at their office location(s)",
  custom: "Any mix of teams, locations, people and websites",
  all: "Every lead",
};

/** Built-in default for a role when no rule is saved. */
export function defaultLevel(role: string, perms: Set<string>, customGrantsSeeAll: boolean): LeadAccessLevel {
  if (role === "owner" || role === "admin") return "all";
  if (role === "guest") return "none";
  if (customGrantsSeeAll) return "all";
  if (!perms.has("see_all_leads")) return "own";
  return "team"; // managers (Amit 2026-11-26: "managers see only their own team's leads by default")
}

/** The rule that applies to this person (null = built-in default), and where it came from. */
async function ruleFor(db: DbLike, orgId: string, userId: string, role: string, customRoleId: string | null) {
  const subjects = [
    and(eq(schema.leadAccessRules.subjectKind, "user"), eq(schema.leadAccessRules.subjectId, userId)),
    customRoleId ? and(eq(schema.leadAccessRules.subjectKind, "custom_role"), eq(schema.leadAccessRules.subjectId, customRoleId)) : undefined,
    and(eq(schema.leadAccessRules.subjectKind, "role"), eq(schema.leadAccessRules.subjectId, role)),
  ];
  const rows = await db
    .select()
    .from(schema.leadAccessRules)
    .where(and(eq(schema.leadAccessRules.organizationId, orgId), or(...subjects)));
  const pick = (k: "user" | "custom_role" | "role") => rows.find((r) => r.subjectKind === k);
  const r = pick("user") ?? pick("custom_role") ?? pick("role") ?? null;
  return r;
}

/** Members of these teams. */
async function teamPeople(db: DbLike, orgId: string, teamIds: string[]) {
  if (!teamIds.length) return [];
  const rows = await db
    .select({ userId: schema.teamMembers.userId })
    .from(schema.teamMembers)
    .where(and(eq(schema.teamMembers.organizationId, orgId), inArray(schema.teamMembers.teamId, teamIds.filter(isUuid))));
  return rows.map((r) => r.userId);
}

/** People working at these office locations (their profile's location, or a team based there). */
async function locationPeople(db: DbLike, orgId: string, locationIds: string[]) {
  const locs = locationIds.filter(isUuid);
  if (!locs.length) return [];
  const a = await db
    .select({ userId: schema.memberProfiles.userId })
    .from(schema.memberProfiles)
    .where(and(eq(schema.memberProfiles.organizationId, orgId), inArray(schema.memberProfiles.locationId, locs)));
  const b = await db
    .select({ userId: schema.teamMembers.userId })
    .from(schema.teamMembers)
    .innerJoin(schema.teams, eq(schema.teams.id, schema.teamMembers.teamId))
    .where(and(eq(schema.teamMembers.organizationId, orgId), inArray(schema.teams.locationId, locs)));
  return [...a, ...b].map((r) => r.userId);
}

const isUuid = (s: string) => /^[0-9a-f-]{36}$/i.test(s);

/** The person's own teams and office locations (used when a Team / Location rule doesn't name any). */
export async function homeOf(db: DbLike, orgId: string, userId: string) {
  const teams = await db
    .select({ teamId: schema.teamMembers.teamId, locationId: schema.teams.locationId })
    .from(schema.teamMembers)
    .innerJoin(schema.teams, eq(schema.teams.id, schema.teamMembers.teamId))
    .where(and(eq(schema.teamMembers.organizationId, orgId), eq(schema.teamMembers.userId, userId)));
  const [p] = await db
    .select({ locationId: schema.memberProfiles.locationId })
    .from(schema.memberProfiles)
    .where(and(eq(schema.memberProfiles.organizationId, orgId), eq(schema.memberProfiles.userId, userId)))
    .limit(1);
  const locationIds = p?.locationId ? [p.locationId] : [...new Set(teams.map((t) => t.locationId).filter((x): x is string => Boolean(x)))];
  return { teamIds: teams.map((t) => t.teamId), locationIds };
}

/** Build the scope from a rule (or the default) — exported so "Preview as…" can try an unsaved rule. */
export async function scopeFromRule(
  db: DbLike,
  orgId: string,
  userId: string,
  role: string,
  perms: Set<string>,
  rule: Pick<LeadAccessRule, "level" | "teamIds" | "locationIds" | "userIds" | "sourceIds" | "seeUnassigned" | "maskContact" | "canExport"> | null,
  from: LeadScope["from"],
  customGrantsSeeAll = false,
): Promise<LeadScope> {
  const canAssign = perms.has("assign_leads");
  if (role === "owner")
    return { userId, role, level: "all", userIds: null, sourceIds: null, unassigned: true, maskContact: false, tapToCall: false, canExport: true, canAssign: true, from: "owner" };
  const level: LeadAccessLevel = role === "guest" ? "none" : (rule?.level ?? defaultLevel(role, perms, customGrantsSeeAll));
  let userIds: string[] | null = [userId];
  if (level === "none") userIds = [];
  else if (level === "all") userIds = null;
  else if (level === "team") {
    const teamIds = rule?.teamIds.length ? rule.teamIds : (await homeOf(db, orgId, userId)).teamIds;
    userIds = [userId, ...(await teamPeople(db, orgId, teamIds))];
  } else if (level === "location") {
    const locs = rule?.locationIds.length ? rule.locationIds : (await homeOf(db, orgId, userId)).locationIds;
    userIds = [userId, ...(await locationPeople(db, orgId, locs))];
  } else if (level === "custom") {
    const t = rule?.teamIds ?? [], l = rule?.locationIds ?? [], u = rule?.userIds ?? [];
    userIds = !t.length && !l.length && !u.length ? null : [userId, ...(await teamPeople(db, orgId, t)), ...(await locationPeople(db, orgId, l)), ...u];
  }
  return {
    userId,
    role,
    level,
    userIds: userIds && [...new Set(userIds)],
    sourceIds: level !== "own" && level !== "none" && rule?.sourceIds.length ? rule.sourceIds : null,
    unassigned: level === "none" || level === "own" ? false : (rule?.seeUnassigned ?? canAssign),
    maskContact: level === "none" ? true : (rule?.maskContact ?? false),
    tapToCall: role === "admin" ? false : await tapToCallOn(db, orgId),
    canExport: level === "none" ? false : (rule?.canExport ?? role === "admin"),
    canAssign: level === "none" ? false : canAssign,
    from,
  };
}

async function tapToCallOn(db: DbLike, orgId: string) {
  const s = await db.query.leadSettings.findFirst({ where: eq(schema.leadSettings.organizationId, orgId), columns: { tapToCallSince: true } });
  return Boolean(s?.tapToCallSince);
}

/** What leads this person may see in this organisation. Not a member → "none". */
export async function leadScopeOf(db: DbLike, orgId: string, userId: string): Promise<LeadScope> {
  const acc = await memberAccess(db, orgId, userId);
  const none: LeadScope = { userId, role: acc?.role ?? "none", level: "none", userIds: [], sourceIds: null, unassigned: false, maskContact: true, tapToCall: true, canExport: false, canAssign: false, from: "default" };
  if (!acc) return { ...none, role: "none" };
  // "Work on leads" switched off for their role (Settings → Roles): no Leads at all
  if (acc.role !== "owner" && !acc.permissions.has("use_leads")) return none;
  const rule = acc.role === "owner" ? null : await ruleFor(db, orgId, userId, acc.role, acc.custom?.id ?? null);
  const from: LeadScope["from"] = !rule ? "default" : (rule.subjectKind as LeadScope["from"]);
  // "See others' leads" given beyond the role's code default (a custom role, or Settings → Roles for the built-in
  // role) widens the default lead access the same way
  const explicitSeeAll = acc.permissions.has("see_all_leads") && !(BUILTIN_PERMISSIONS[acc.role as Role] as readonly string[] | undefined)?.includes("see_all_leads");
  return scopeFromRule(db, orgId, userId, acc.role, acc.permissions, rule, from, explicitSeeAll);
}

/** SQL condition for the leads table (undefined = no limit). */
export function leadScopeWhere(s: LeadScope): SQL | undefined {
  if (s.level === "none") return sql`false`;
  const L = schema.leads;
  const own = eq(L.assignedTo, s.userId);
  if (s.userIds === null && s.sourceIds === null && s.unassigned) return undefined;
  let who: SQL | undefined;
  if (s.userIds === null) who = s.unassigned ? undefined : isNotNull(L.assignedTo);
  else who = s.unassigned ? or(inArray(L.assignedTo, s.userIds), isNull(L.assignedTo)) : inArray(L.assignedTo, s.userIds);
  const site = s.sourceIds ? inArray(L.sourceId, s.sourceIds) : undefined;
  const wider = and(who ?? sql`true`, site);
  return or(own, wider);
}

/** Same rule in code, for one lead already loaded. */
export function canSeeLead(s: LeadScope, lead: { assignedTo: string | null; sourceId: string }): boolean {
  if (s.level === "none") return false;
  if (lead.assignedTo === s.userId) return true;
  if (s.sourceIds && !s.sourceIds.includes(lead.sourceId)) return false;
  if (!lead.assignedTo) return s.unassigned;
  return s.userIds === null || s.userIds.includes(lead.assignedTo);
}

/** "+1 614 ••• ••87" — keeps the start and the last 2 digits. */
export function maskPhone(p: string | null): string | null {
  if (!p) return p;
  const digits = p.replace(/\D/g, "");
  if (digits.length < 6) return "•••";
  return `${p.slice(0, Math.min(6, p.length - 4))} ••• ••${digits.slice(-2)}`;
}
/** "j•••@gmail.com" */
export function maskEmail(e: string | null): string | null {
  if (!e) return e;
  const [u, d] = e.split("@");
  return `${(u ?? "").slice(0, 1)}•••@${d ?? ""}`;
}

/** Phone numbers typed inside text (10 digits or more, however they are spaced), so a customer's note doesn't give the number away. */
export const NUMBER_HIDDEN = "[number hidden]";
export function hidePhones(text: string): string {
  return text.replace(/(?<![\w])\+?\(?\d(?:[\s().\-–/]{0,3}\d){9,14}(?!\w)/g, NUMBER_HIDDEN);
}
/** Text leads often have the number as the customer's name: those become null ("Customer"). */
export function hidePhoneName(name: string | null): string | null {
  const out = name && hidePhones(name);
  return !out || out.trim() === NUMBER_HIDDEN ? null : out;
}
/** The same for a lead's history (notes, website updates). */
export function hidePhonesIn<T>(v: T): T {
  if (typeof v === "string") return hidePhones(v) as T;
  if (Array.isArray(v)) return v.map(hidePhonesIn) as T;
  if (v && typeof v === "object" && !(v instanceof Date)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, hidePhonesIn(x)])) as T;
  return v;
}

/**
 * Tap to call: is the number still hidden from this person? Until the customer has had a first reply, only the person
 * who tapped "Call customer" (and owners and admins) sees it. After the first reply Lead access alone decides.
 */
export function mustTapToSee(s: Pick<LeadScope, "tapToCall" | "userId">, lead: { firstReplyAt: Date | null; callBy: string | null }): boolean {
  return s.tapToCall && !lead.firstReplyAt && lead.callBy !== s.userId;
}

/** For lists: the lead's name, without a phone number in it while the number is hidden from this person. */
export function maskLeadNames<T extends { name: string | null; firstReplyAt: Date | null; callBy: string | null }>(s: Pick<LeadScope, "tapToCall" | "userId">, rows: T[]): T[] {
  return s.tapToCall ? rows.map((r) => (mustTapToSee(s, r) ? { ...r, name: hidePhoneName(r.name) } : r)) : rows;
}

type Maskable = { assignedTo: string | null; firstReplyAt: Date | null; callBy: string | null; name?: string | null; message?: string | null; phone?: string | null; email?: string | null };

/**
 * Hide phone + email (and the site's admin link) when Lead access says so and the lead isn't theirs, and the phone number
 * everywhere on the lead until they tap "Call customer" (tapHidden).
 */
export function maskLead<T extends Maskable>(s: LeadScope, lead: T): T & { masked?: boolean; tapHidden?: boolean } {
  let out: T & { masked?: boolean; tapHidden?: boolean } = lead;
  if (s.maskContact && lead.assignedTo !== s.userId)
    out = { ...out, phone: maskPhone(lead.phone ?? null), email: maskEmail(lead.email ?? null), ...("adminUrl" in lead ? { adminUrl: null } : {}), masked: true };
  if (mustTapToSee(s, lead))
    out = {
      ...out,
      phone: null,
      ...("adminUrl" in lead ? { adminUrl: null } : {}),
      ...(lead.name ? { name: hidePhoneName(lead.name) } : {}),
      ...(lead.message ? { message: hidePhones(lead.message) } : {}),
      tapHidden: true,
    };
  return out;
}

/** Of these people, who may see this lead (alerts and pushes only go to them). */
export async function filterCanSee(db: DbLike, orgId: string, userIds: string[], lead: { assignedTo: string | null; sourceId: string }) {
  const out: string[] = [];
  for (const u of new Set(userIds)) if (canSeeLead(await leadScopeOf(db, orgId, u), lead)) out.push(u);
  return out;
}

/** All saved rules of an organisation (Settings → Lead access). */
export async function listLeadAccessRules(db: DbLike, orgId: string) {
  return db.select().from(schema.leadAccessRules).where(eq(schema.leadAccessRules.organizationId, orgId));
}

export type LeadAccessInput = {
  subjectKind: "role" | "custom_role" | "user";
  subjectId: string;
  level: LeadAccessLevel;
  teamIds?: string[];
  locationIds?: string[];
  userIds?: string[];
  sourceIds?: string[];
  seeUnassigned?: boolean | null;
  maskContact?: boolean;
  canExport?: boolean | null;
};

/** Save (or replace) one rule. */
export async function saveLeadAccessRule(db: DbLike, orgId: string, by: string, r: LeadAccessInput) {
  const values = {
    organizationId: orgId,
    subjectKind: r.subjectKind,
    subjectId: r.subjectId,
    level: r.level,
    teamIds: r.teamIds ?? [],
    locationIds: r.locationIds ?? [],
    userIds: r.userIds ?? [],
    sourceIds: r.sourceIds ?? [],
    seeUnassigned: r.seeUnassigned ?? null,
    maskContact: r.maskContact ?? false,
    canExport: r.canExport ?? null,
    updatedAt: new Date(),
    updatedBy: by,
  };
  await db
    .insert(schema.leadAccessRules)
    .values(values)
    .onConflictDoUpdate({ target: [schema.leadAccessRules.organizationId, schema.leadAccessRules.subjectKind, schema.leadAccessRules.subjectId], set: values });
}

/** Remove a rule (that person / role goes back to the default). */
export async function deleteLeadAccessRule(db: DbLike, orgId: string, subjectKind: string, subjectId: string) {
  await db
    .delete(schema.leadAccessRules)
    .where(and(eq(schema.leadAccessRules.organizationId, orgId), eq(schema.leadAccessRules.subjectKind, subjectKind as "user"), eq(schema.leadAccessRules.subjectId, subjectId)));
}
