/**
 * Billing: active-person counting, the organisation's plan, GST invoices. The Razorpay calls are in ./razorpay.ts.
 * Money is always whole paise (integers).
 */
import { and, desc, eq, gte, isNotNull, lt, ne, sql } from "drizzle-orm";
import type { Db } from "../index";
import type { Tx } from "../leads/core";
import * as schema from "../schema/index";
import { billingMonth, computeGst, financialYear, invoiceNumber, monthBoundsUtc, monthRange, previousMonth, stateCode } from "./gst";
import { ACTIVE_USER_RULE, billingEnforced, planByKey, YEARLY_MONTHS_CHARGED } from "./plans";

type DbLike = Db | Tx;
export type OrgBilling = typeof schema.orgBilling.$inferSelect;
export type Invoice = typeof schema.invoices.$inferSelect;

/** Mark this person active in this organisation for the current month. Cheap: one insert that usually does nothing. */
export async function touchActivity(db: DbLike, organizationId: string, userId: string, now = new Date()) {
  await db.insert(schema.memberActivity).values({ organizationId, userId, month: billingMonth(now) }).onConflictDoNothing();
}

/**
 * People who count for the bill in `month` ("2026-11"): current members (minus excluded roles) who signed in
 * (member_activity) or posted a message that month. See ACTIVE_USER_RULE in ./plans.ts — Amit to confirm.
 */
export async function activeUserIds(db: DbLike, organizationId: string, month: string): Promise<string[]> {
  const members = await db.select({ userId: schema.members.userId, role: schema.members.role }).from(schema.members).where(eq(schema.members.organizationId, organizationId));
  const eligible = new Set(members.filter((m) => !ACTIVE_USER_RULE.excludeRoles.includes(m.role)).map((m) => m.userId));
  const active = new Set<string>();
  if (ACTIVE_USER_RULE.countSignedIn) {
    const rows = await db
      .select({ userId: schema.memberActivity.userId })
      .from(schema.memberActivity)
      .where(and(eq(schema.memberActivity.organizationId, organizationId), eq(schema.memberActivity.month, month)));
    for (const r of rows) active.add(r.userId);
  }
  if (ACTIVE_USER_RULE.countPosted) {
    const { from, to } = monthBoundsUtc(month);
    const rows = await db
      .selectDistinct({ userId: schema.messages.authorId })
      .from(schema.messages)
      .where(and(eq(schema.messages.organizationId, organizationId), gte(schema.messages.createdAt, from), lt(schema.messages.createdAt, to), isNotNull(schema.messages.authorId), ne(schema.messages.kind, "system")));
    for (const r of rows) if (r.userId) active.add(r.userId);
  }
  return [...active].filter((u) => eligible.has(u)).sort();
}

export async function getOrgBilling(db: DbLike, organizationId: string): Promise<OrgBilling> {
  const row = await db.query.orgBilling.findFirst({ where: eq(schema.orgBilling.organizationId, organizationId) });
  if (row) return row;
  await db.insert(schema.orgBilling).values({ organizationId }).onConflictDoNothing();
  return (await db.query.orgBilling.findFirst({ where: eq(schema.orgBilling.organizationId, organizationId) }))!;
}

/** Seller details for invoices, from env (placeholders until Amit fills them in). */
export function sellerDetails() {
  return {
    legalName: process.env.BILLING_LEGAL_NAME || "[BILLING_LEGAL_NAME]",
    gstin: process.env.BILLING_GSTIN || "[BILLING_GSTIN]",
    state: process.env.BILLING_STATE || "",
    stateCode: stateCode(process.env.BILLING_STATE) ?? stateCode(process.env.BILLING_GSTIN) ?? "",
    address: process.env.BILLING_ADDRESS || "[BILLING_ADDRESS]",
  };
}
export const invoicePrefix = () => (process.env.BILLING_INVOICE_PREFIX || "CN").replace(/[^A-Za-z0-9-]/g, "").slice(0, 4) || "CN";

/** Next number in this financial year, atomically (one counter row per FY). */
export async function nextInvoiceSeq(db: DbLike, fy: string): Promise<number> {
  const [r] = await db
    .insert(schema.invoiceCounters)
    .values({ fy, last: 1 })
    .onConflictDoUpdate({ target: schema.invoiceCounters.fy, set: { last: sql`${schema.invoiceCounters.last} + 1` } })
    .returning({ last: schema.invoiceCounters.last });
  return r!.last;
}

export interface InvoiceQuote {
  plan: string;
  activeUsers: number;
  unitPricePaise: number;
  subtotalPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalPaise: number;
  intraState: boolean;
}

/** What `month` costs (or cost) on the organisation's plan. Exempt organisations and Free cost nothing. */
export async function quoteMonth(db: DbLike, organizationId: string, month: string, billing?: OrgBilling): Promise<InvoiceQuote & { userIds: string[] }> {
  const b = billing ?? (await getOrgBilling(db, organizationId));
  const plan = planByKey(b.plan);
  const userIds = await activeUserIds(db, organizationId, month);
  const unit = b.exempt ? 0 : (plan.pricePaise ?? 0);
  const monthly = unit * userIds.length;
  const subtotal = b.interval === "year" ? Math.round((monthly * YEARLY_MONTHS_CHARGED) / 12) : monthly;
  const gst = computeGst(subtotal, sellerDetails().stateCode || null, b.stateCode ?? stateCode(b.gstin));
  return { plan: plan.key, activeUsers: userIds.length, unitPricePaise: unit, ...gst, userIds };
}

/**
 * Issue the GST invoice for `month` (once — a second call returns the existing one). Nothing is issued for exempt
 * organisations or a zero amount. Runs in its own transaction so the number is never skipped by a rollback elsewhere.
 */
export async function issueInvoice(db: Db, organizationId: string, month: string, opts: { now?: Date; test?: boolean } = {}): Promise<Invoice | null> {
  const now = opts.now ?? new Date();
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"invoice:" + organizationId}))`);
    const { start, end } = monthRange(month);
    const existing = await tx.query.invoices.findFirst({ where: and(eq(schema.invoices.organizationId, organizationId), eq(schema.invoices.periodStart, start)) });
    if (existing) return existing;
    const b = await getOrgBilling(tx, organizationId);
    const q = await quoteMonth(tx, organizationId, month, b);
    if (b.exempt || q.subtotalPaise <= 0) return null;
    const org = await tx.query.organizations.findFirst({ where: eq(schema.organizations.id, organizationId) });
    const fy = financialYear(now);
    const seq = await nextInvoiceSeq(tx, fy);
    const seller = sellerDetails();
    const [inv] = await tx
      .insert(schema.invoices)
      .values({
        organizationId,
        number: invoiceNumber(invoicePrefix(), fy, seq),
        fy,
        seq,
        periodStart: start,
        periodEnd: end,
        plan: q.plan,
        activeUsers: q.activeUsers,
        unitPricePaise: q.unitPricePaise,
        subtotalPaise: q.subtotalPaise,
        cgstPaise: q.cgstPaise,
        sgstPaise: q.sgstPaise,
        igstPaise: q.igstPaise,
        totalPaise: q.totalPaise,
        placeOfSupply: b.stateCode ?? stateCode(b.gstin) ?? seller.stateCode ?? null,
        seller,
        buyer: { legalName: b.legalName ?? org?.name ?? organizationId, gstin: b.gstin, stateCode: b.stateCode, address: b.address, email: b.billingEmail },
        test: Boolean(opts.test),
        issuedAt: now,
      })
      .returning();
    return inv!;
  });
}

/** Mark paid (Razorpay webhook or checkout callback). Idempotent. */
export async function markInvoicePaid(db: DbLike, invoiceId: string, payment: { orderId?: string | null; paymentId: string; at?: Date }) {
  const [r] = await db
    .update(schema.invoices)
    .set({ status: "paid", paidAt: payment.at ?? new Date(), razorpayPaymentId: payment.paymentId, ...(payment.orderId ? { razorpayOrderId: payment.orderId } : {}) })
    .where(and(eq(schema.invoices.id, invoiceId), eq(schema.invoices.status, "issued")))
    .returning();
  return r ?? (await db.query.invoices.findFirst({ where: eq(schema.invoices.id, invoiceId) })) ?? null;
}

export async function listInvoices(db: DbLike, organizationId: string, limit = 24) {
  return db.select().from(schema.invoices).where(eq(schema.invoices.organizationId, organizationId)).orderBy(desc(schema.invoices.periodStart)).limit(limit);
}

/**
 * May this organisation add more people? Always yes unless enforcement is switched on (BILLING_ENFORCE=1),
 * the organisation isn't exempt, and the plan has a limit. For Part A's invite flow to call.
 */
export async function canAddMembers(db: DbLike, organizationId: string, adding = 1): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!billingEnforced()) return { ok: true };
  const b = await getOrgBilling(db, organizationId);
  const plan = planByKey(b.plan);
  if (b.exempt || plan.maxUsers === null) return { ok: true };
  const [r] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(schema.members).where(eq(schema.members.organizationId, organizationId));
  if ((r?.n ?? 0) + adding <= plan.maxUsers) return { ok: true };
  return { ok: false, reason: `The ${plan.name} plan is for up to ${plan.maxUsers} people. Change plan in Settings → Plan & billing.` };
}

/** Unpaid invoices more than `graceDays` old (shown as a reminder; Connect never locks anyone out). */
export async function overdueInvoices(db: DbLike, organizationId: string, graceDays = 15, now = new Date()) {
  const cutoff = new Date(now.getTime() - graceDays * 86400_000);
  return db.select().from(schema.invoices).where(and(eq(schema.invoices.organizationId, organizationId), eq(schema.invoices.status, "issued"), lt(schema.invoices.issuedAt, cutoff)));
}

/** Worker, daily: issue last month's invoice for every paying, non-exempt organisation. */
export async function issueDueInvoices(db: Db, now = new Date()) {
  const month = previousMonth(billingMonth(now)); // invoices are for the month that just ended (in arrears)
  const orgs = await db.select().from(schema.orgBilling).where(and(eq(schema.orgBilling.exempt, false), sql`${schema.orgBilling.plan} <> 'free'`));
  const issued: Invoice[] = [];
  for (const o of orgs) {
    const inv = await issueInvoice(db, o.organizationId, month, { now });
    if (inv) issued.push(inv);
  }
  return { month, issued };
}
