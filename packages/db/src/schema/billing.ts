/**
 * Billing (Phase 6): plan per organisation, monthly active people, GST invoices, Razorpay events.
 * Prices and plan limits live in ../billing/plans.ts (one file, placeholder values — Amit to confirm).
 */
import { boolean, date, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { organizations, users } from "./auth";

const ts = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => ts("created_at").notNull().defaultNow();

/** One row per organisation once anyone opens Plan & billing (or the seed creates it). */
export const orgBilling = pgTable("org_billing", {
  organizationId: text("organization_id")
    .primaryKey()
    .references(() => organizations.id, { onDelete: "cascade" }),
  plan: text("plan").notNull().default("free"), // key in PLANS
  interval: text("interval").$type<"month" | "year">().notNull().default("month"),
  exempt: boolean("exempt").notNull().default(false), // never billed, never limited (JD Fusion, customer #1)
  // Buyer details printed on GST invoices
  legalName: text("legal_name"),
  gstin: text("gstin"),
  stateCode: text("state_code"), // GST state code, "09" = Uttar Pradesh; decides CGST+SGST vs IGST
  address: text("address"),
  billingEmail: text("billing_email"),
  razorpayCustomerId: text("razorpay_customer_id"),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  updatedBy: text("updated_by").references(() => users.id, { onDelete: "set null" }),
});

/** "Was active this month": a row per person per organisation per billing month (IST, "2026-11"). */
export const memberActivity = pgTable(
  "member_activity",
  {
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    month: text("month").notNull(), // "YYYY-MM" in India time
    firstSeenAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.month, t.userId] })],
);

/** GST tax invoices. Numbers run per Indian financial year (April–March): CN/2026-27/0001. */
export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    number: text("number").notNull(),
    fy: text("fy").notNull(), // "2026-27"
    seq: integer("seq").notNull(),
    periodStart: date("period_start").notNull(),
    periodEnd: date("period_end").notNull(),
    plan: text("plan").notNull(),
    activeUsers: integer("active_users").notNull(),
    unitPricePaise: integer("unit_price_paise").notNull(),
    subtotalPaise: integer("subtotal_paise").notNull(),
    cgstPaise: integer("cgst_paise").notNull().default(0),
    sgstPaise: integer("sgst_paise").notNull().default(0),
    igstPaise: integer("igst_paise").notNull().default(0),
    totalPaise: integer("total_paise").notNull(),
    placeOfSupply: text("place_of_supply"), // GST state code of the buyer
    seller: jsonb("seller").$type<Record<string, string>>().notNull(), // snapshot at issue time
    buyer: jsonb("buyer").$type<Record<string, string | null>>().notNull(),
    status: text("status").$type<"issued" | "paid" | "void">().notNull().default("issued"),
    test: boolean("test").notNull().default(false), // demo / test-mode invoices
    razorpayOrderId: text("razorpay_order_id"),
    razorpayPaymentId: text("razorpay_payment_id"),
    issuedAt: createdAt(),
    paidAt: ts("paid_at"),
  },
  (t) => [
    uniqueIndex("invoices_number_uniq").on(t.number),
    uniqueIndex("invoices_fy_seq_uniq").on(t.fy, t.seq),
    uniqueIndex("invoices_org_period_uniq").on(t.organizationId, t.periodStart),
    index("invoices_org_idx").on(t.organizationId, t.issuedAt.desc()),
  ],
);

/** Next invoice number per financial year (one counter for the whole platform — Connect is the seller). */
export const invoiceCounters = pgTable("invoice_counters", {
  fy: text("fy").primaryKey(),
  last: integer("last").notNull().default(0),
});

/** Razorpay webhook events already processed (Razorpay retries with the same id). */
export const billingEvents = pgTable("billing_events", {
  eventId: text("event_id").primaryKey(),
  type: text("type").notNull(),
  organizationId: text("organization_id").references(() => organizations.id, { onDelete: "set null" }),
  receivedAt: createdAt(),
});
