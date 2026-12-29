/**
 * Real sales from the CRM, matched to website leads (2026-12-29). The CRM sends its whole recent order list every few
 * minutes. Only orders that match a lead are kept; sending the same list again changes nothing.
 */
import { and, eq, gte, inArray, isNotNull, isNull, notInArray, or, sql, type SQL } from "drizzle-orm";
import * as schema from "../schema/index";
import type { Tx } from "./core";
import { normalizeEmail, normalizePhone } from "./normalize";

/** An email used by this many customers with different phones is a filler address, not a customer. */
const FILLER_EMAIL_PHONES = 3;
const DAY = 86400_000;

export type CleanSale = { id: string; phones: string[]; email: string | null; amount: number; orderDay: string; saleAt: Date; soldAt: Date };

/** 0000000000, 1111111111… typed when the customer gave no number. */
const fillerPhone = (p: string) => /^(\d)\1+$/.test(p.replace(/^\+1/, ""));

/**
 * The latest moment the sale can have happened. Order dates have no time and may be the US or the Indian day, so the
 * day ends when it has ended in the whole US.
 */
export function saleMoment(orderDate: string | null, enteredAt: Date): Date {
  if (!orderDate) return enteredAt;
  const dayEnd = Date.parse(`${orderDate}T00:00:00Z`) + DAY + 8 * 3600_000;
  return new Date(Math.min(dayEnd, enteredAt.getTime()));
}

/**
 * When the customer bought, for the dashboard's periods: the time the order was typed in, if that was on the order's
 * own day (which starts in India and ends in the US). Typed in later: the evening of the order date, India time.
 */
export function soldMoment(orderDate: string | null, enteredAt: Date): Date {
  if (!orderDate) return enteredAt;
  const utc = Date.parse(`${orderDate}T00:00:00Z`);
  const sameDay = enteredAt.getTime() < utc + DAY + 8 * 3600_000;
  return sameDay ? enteredAt : new Date(utc + 18 * 3600_000);
}

export function cleanSale(raw: unknown): CleanSale | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === "number" || typeof r.id === "string" ? String(r.id).trim().slice(0, 60) : "";
  const enteredAt = new Date(typeof r.enteredAt === "string" ? r.enteredAt : NaN);
  if (!id || Number.isNaN(enteredAt.getTime())) return null;
  const phones = (Array.isArray(r.phones) ? r.phones : []).slice(0, 5).map(normalizePhone).filter((p): p is string => !!p && !fillerPhone(p));
  const orderDate = typeof r.orderDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.orderDate) && !Number.isNaN(Date.parse(r.orderDate)) ? r.orderDate : null;
  const amount = typeof r.amount === "number" && r.amount > 0 && r.amount < 1e9 ? Math.round(r.amount * 100) / 100 : 0;
  return { id, phones: [...new Set(phones)], email: normalizeEmail(r.email), amount, orderDay: orderDate ?? enteredAt.toISOString().slice(0, 10), saleAt: saleMoment(orderDate, enteredAt), soldAt: soldMoment(orderDate, enteredAt) };
}

export type MatchLead = { id: string; phone: string | null; email: string | null; receivedAt: Date };

/** The newest lead before the sale with the same phone; only if there is none, the same email. */
export function matchSale(sale: Pick<CleanSale, "phones" | "email" | "saleAt">, leads: MatchLead[], fillerEmails: ReadonlySet<string> = new Set()) {
  const to = sale.saleAt.getTime();
  const newest = (same: (l: MatchLead) => boolean) =>
    leads.reduce<MatchLead | null>((best, l) => {
      const at = l.receivedAt.getTime();
      return at <= to && same(l) && (!best || at > best.receivedAt.getTime()) ? l : best;
    }, null);
  const byPhone = newest((l) => !!l.phone && sale.phones.includes(l.phone));
  if (byPhone) return { leadId: byPhone.id, matchedBy: "phone" as const };
  const byEmail = sale.email && !fillerEmails.has(sale.email) ? newest((l) => l.email === sale.email) : null;
  return byEmail ? { leadId: byEmail.id, matchedBy: "email" as const } : null;
}

/** Match the CRM's order list (every order dated `since` or later) to leads and keep the matches. */
export async function saveCrmSales(tx: Tx, orgId: string, since: string, raw: unknown[]) {
  const S = schema.leadSales;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"leadsales:" + orgId}))`);
  const clean = raw.map(cleanSale).filter((c): c is CleanSale => !!c);
  const sales = [...new Map(clean.map((c) => [c.id, c])).values()];
  const skipped = raw.length - clean.length;
  if (!sales.length) return { received: raw.length, matched: 0, removed: 0, skipped };

  const phonesOf = new Map<string, Set<string>>();
  for (const s of sales) if (s.email && s.phones[0]) phonesOf.set(s.email, (phonesOf.get(s.email) ?? new Set()).add(s.phones[0]));
  const filler = new Set([...phonesOf].filter(([, p]) => p.size >= FILLER_EMAIL_PHONES).map(([e]) => e));
  const leads = await tx
    .select({ id: schema.leads.id, phone: schema.leads.phone, email: schema.leads.email, receivedAt: schema.leads.receivedAt })
    .from(schema.leads)
    .where(and(eq(schema.leads.organizationId, orgId), isNull(schema.leads.deletedAt), eq(schema.leads.test, false), or(isNotNull(schema.leads.phone), isNotNull(schema.leads.email))));

  const old = new Map((await tx.select().from(S).where(eq(S.organizationId, orgId))).map((s) => [s.externalId, s]));
  const unmatched: string[] = [];
  let matched = 0;
  for (const s of sales) {
    const m = matchSale(s, leads, filler);
    if (!m) {
      if (old.has(s.id)) unmatched.push(s.id); // the phone was corrected in the CRM, or the lead was deleted
      continue;
    }
    matched++;
    const row = { ...m, amount: s.amount, orderDay: s.orderDay, soldAt: s.soldAt };
    const was = old.get(s.id);
    if (!was) await tx.insert(S).values({ ...row, organizationId: orgId, externalId: s.id });
    else if (was.leadId !== row.leadId || was.matchedBy !== row.matchedBy || was.amount !== row.amount || was.orderDay !== row.orderDay || was.soldAt.getTime() !== row.soldAt.getTime()) await tx.update(S).set(row).where(eq(S.id, was.id));
  }
  if (unmatched.length) await tx.delete(S).where(and(eq(S.organizationId, orgId), inArray(S.externalId, unmatched)));
  // Missing from the list = deleted in the CRM. Not when part of the list was unreadable: that is a fault, not a clean-up.
  const removed = skipped ? [] : await tx.delete(S).where(and(eq(S.organizationId, orgId), gte(S.orderDay, since), notInArray(S.externalId, sales.map((s) => s.id)))).returning({ id: S.id });
  return { received: raw.length, matched, removed: removed.length, skipped };
}

/** Converted: a real sale in the CRM, or marked won by a person. */
export const leadWonSql = (): SQL => sql`(${schema.leads.status} = 'won' or exists (select 1 from lead_sales ls where ls.lead_id = ${schema.leads.id}))`;

/** Marked won by a person, with no order in the CRM. Counts as a sale on the day it was marked, without revenue. */
export const leadWonByHandSql = (): SQL => sql`(${schema.leads.status} = 'won' and not exists (select 1 from lead_sales ls where ls.lead_id = ${schema.leads.id}))`;

/** What this lead's sales brought in (USD). */
export const leadRevenueSql = (): SQL => sql`(select coalesce(sum(ls.amount), 0) from lead_sales ls where ls.lead_id = ${schema.leads.id})`;
