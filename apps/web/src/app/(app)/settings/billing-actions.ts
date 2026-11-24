"use server";

import { eq } from "drizzle-orm";
import { audit, getDb, schema } from "@connect/db";
import { billingMonth, getOrgBilling, GSTIN_RE, issueInvoice, PLANS, previousMonth, stateCode } from "@connect/db/billing";
import { requireOrg } from "@/lib/session";

type Result = { ok: true; message?: string } | { ok: false; error: string };

/** Plan & billing changes: organisation owners only (board SetBilling: "Owner only"). */
async function requireOwner() {
  const ctx = await requireOrg();
  if (ctx.role !== "owner") throw new Error("Only the organisation owner can change billing");
  return ctx;
}

export async function setPlan(plan: string, interval: "month" | "year"): Promise<Result> {
  const ctx = await requireOwner();
  const p = PLANS.find((x) => x.key === plan && x.selfServe);
  if (!p) return { ok: false, error: "That plan can't be chosen here" };
  const db = getDb();
  await getOrgBilling(db, ctx.org.id);
  await db.update(schema.orgBilling).set({ plan: p.key, interval: interval === "year" ? "year" : "month", updatedAt: new Date(), updatedBy: ctx.user.id }).where(eq(schema.orgBilling.organizationId, ctx.org.id));
  await audit(db, { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "billing.plan_changed", data: { plan: p.key, interval } });
  return { ok: true, message: `Now on ${p.name}${interval === "year" ? " (yearly)" : ""}. It applies from this month's bill.` };
}

export async function saveBillingEntity(form: FormData): Promise<Result> {
  const ctx = await requireOwner();
  const s = (k: string, n: number) => String(form.get(k) ?? "").trim().slice(0, n) || null;
  const gstin = s("gstin", 15)?.toUpperCase() ?? null;
  if (gstin && !GSTIN_RE.test(gstin)) return { ok: false, error: "That GSTIN doesn't look right (15 characters, e.g. 09AAACJ1234F1Z5)" };
  const st = stateCode(s("stateCode", 40)) ?? (gstin ? stateCode(gstin) : null);
  if (gstin && st && st !== gstin.slice(0, 2)) return { ok: false, error: "The state doesn't match the first two digits of the GSTIN" };
  const email = s("billingEmail", 200);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "Check the billing email" };
  const db = getDb();
  await getOrgBilling(db, ctx.org.id);
  await db
    .update(schema.orgBilling)
    .set({ legalName: s("legalName", 200), gstin, stateCode: st, address: s("address", 500), billingEmail: email, updatedAt: new Date(), updatedBy: ctx.user.id })
    .where(eq(schema.orgBilling.organizationId, ctx.org.id));
  await audit(db, { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "billing.entity_saved" });
  return { ok: true, message: "Saved. New invoices use these details." };
}

/** Issue last month's invoice now (the worker also does this on the 1st). */
export async function issueLastMonth(): Promise<Result> {
  const ctx = await requireOwner();
  const month = previousMonth(billingMonth(new Date()));
  const inv = await issueInvoice(getDb(), ctx.org.id, month, { test: process.env.NODE_ENV !== "production" });
  if (!inv) return { ok: true, message: `Nothing to bill for ${month} (free plan, exempt, or no active people).` };
  return { ok: true, message: `Invoice ${inv.number} for ${month}.` };
}
