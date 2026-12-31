/**
 * "Needs you" for the Leads icon (2026-11-26, Amit: leads that have been worked on shouldn't count).
 * A lead counts when it is still New, has no reply logged, is yours (or unassigned and you may see unassigned
 * leads), and you haven't opened it since it came in — or since it was given to you.
 * Since 2026-12-31 (Amit: a text nobody read must not be overlooked) it also counts when it is yours or unassigned and
 * the customer's newest text is unread, whatever its status.
 */
import { and, eq, isNull, or, sql, type SQL } from "drizzle-orm";
import * as schema from "../schema/index";
import type { Db, Tx } from "../index";
import { leadScopeWhere, type LeadScope } from "./access";

/** Opening a lead (website or phone) marks it seen for this person. */
export async function markLeadRead(db: Db | Tx, orgId: string, leadId: string, userId: string) {
  await db
    .insert(schema.leadReads)
    .values({ organizationId: orgId, leadId, userId, readAt: new Date() })
    .onConflictDoUpdate({ target: [schema.leadReads.leadId, schema.leadReads.userId], set: { readAt: new Date() } });
}

/**
 * SQL: the customer texted and this person hasn't opened the lead since. An answer from a person on the team clears it for
 * everybody; one from the AI doesn't, because then still nobody here has read it. Counted from when Connect heard of
 * the text, so opening a lead just before a text arrives doesn't hide that text.
 */
export function unreadText(userId: string): SQL {
  const L = schema.leads;
  // A lead that began as a text: that first text counts until somebody replied
  const came = sql`greatest(${L.customerTextInAt}, ${L.lastCustomerTextAt}, case when ${L.kind} = 'inbound_text' and ${L.status} = 'new' and ${L.firstReplyAt} is null then ${L.createdAt} end)`;
  return and(
    isNull(L.deletedAt),
    eq(L.test, false),
    sql`${came} is not null`,
    sql`not coalesce(${L.lastStaffTextAt} >= ${came}, false)`,
    sql`not exists (select 1 from lead_reads r where r.lead_id = ${L.id} and r.user_id = ${userId} and r.read_at >= ${came})`,
  )!;
}

/** SQL: the newest message either way (the customer, a person here or the AI), or when the lead came in. Needs a query with a join, so that column names carry their table. */
export function lastMessageAt(): SQL<Date> {
  const L = schema.leads;
  return sql<Date>`greatest(${L.receivedAt}, ${L.lastCustomerTextAt}, ${L.lastStaffTextAt}, (select max(coalesce(d.started_at, d.created_at)) from lead_ai_texts d where d.lead_id = ${L.id} and d.status = 'sent' and d.text is not null))`.mapWith(L.receivedAt);
}

/** SQL for leads that still need this person (see above). */
export function leadsNeedingYou(userId: string, scope: LeadScope): SQL {
  const L = schema.leads;
  return and(
    isNull(L.deletedAt),
    eq(L.test, false),
    scope.unassigned ? or(eq(L.assignedTo, userId), isNull(L.assignedTo)) : eq(L.assignedTo, userId),
    leadScopeWhere(scope),
    or(
      and(
        eq(L.status, "new"),
        isNull(L.firstReplyAt),
        sql`not exists (select 1 from lead_reads r where r.lead_id = ${L.id} and r.user_id = ${userId} and r.read_at >= coalesce(${L.assignedAt}, ${L.receivedAt}))`,
      ),
      unreadText(userId),
    ),
  )!;
}
