/**
 * "Needs you" for the Leads icon (2026-11-26, Amit: leads that have been worked on shouldn't count).
 * A lead counts when it is still New, has no reply logged, is yours (or unassigned and you may see unassigned
 * leads), and you haven't opened it since it came in — or since it was given to you.
 */
import { and, eq, isNull, notInArray, or, sql, type SQL } from "drizzle-orm";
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

/** SQL for leads that still need this person (see above). */
export function leadsNeedingYou(userId: string, scope: LeadScope): SQL {
  const L = schema.leads;
  return and(
    eq(L.status, "new"),
    isNull(L.firstReplyAt),
    isNull(L.deletedAt),
    eq(L.test, false),
    notInArray(L.status, ["won", "lost"]),
    scope.unassigned ? or(eq(L.assignedTo, userId), isNull(L.assignedTo)) : eq(L.assignedTo, userId),
    leadScopeWhere(scope),
    sql`not exists (select 1 from lead_reads r where r.lead_id = ${L.id} and r.user_id = ${userId} and r.read_at >= coalesce(${L.assignedAt}, ${L.receivedAt}))`,
  )!;
}
