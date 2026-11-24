/**
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 *  PLANS AND PRICES — the one place to change them.                         ⚠ AMIT TO CONFIRM
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 *  Every number below is a PLACEHOLDER copied from the design board (SetBilling). Nothing is charged
 *  until Razorpay keys are set AND an organisation is moved off the Free plan. JD Fusion is exempt.
 *
 *  Prices are in paise (₹1 = 100 paise), per ACTIVE person per month, before GST.
 */

export const GST_RATE_PERCENT = 18; // SaaS / IT services in India
export const SAC_CODE = "998314"; // ⚠ placeholder — Amit's CA to confirm the SAC for a subscription SaaS

export interface Plan {
  key: string;
  name: string;
  pricePaise: number | null; // per active person per month; null = "Contact sales"
  maxUsers: number | null; // null = no limit
  historyDays: number | null;
  blurb: string;
  selfServe: boolean; // can be chosen on the Plan & billing page
}

export const PLANS: Plan[] = [
  { key: "free", name: "Free", pricePaise: 0, maxUsers: 10, historyDays: 90, blurb: "Up to 10 people · 90-day history · 3 projects", selfServe: true },
  { key: "standard", name: "Standard", pricePaise: 79_00, maxUsers: null, historyDays: null, blurb: "Unlimited history · tasks & boards · 10 apps", selfServe: true },
  { key: "business", name: "Business", pricePaise: 149_00, maxUsers: null, historyDays: null, blurb: "SSO, manager dashboard, approvals, audit log", selfServe: true },
  { key: "enterprise", name: "Enterprise", pricePaise: null, maxUsers: null, historyDays: null, blurb: "Data residency, SLA, dedicated support", selfServe: false },
];

/** Yearly billing = this many months' price for 12 months (board: "save 2 months"). */
export const YEARLY_MONTHS_CHARGED = 10;

/**
 * Who counts as an ACTIVE person in a billing month.                                ⚠ AMIT TO CONFIRM
 * Default: a member of the organisation who opened Connect (web, phone or desktop — any signed-in visit) OR
 * posted a message during that calendar month (India time). People who were invited but never came are free.
 */
export const ACTIVE_USER_RULE = {
  countSignedIn: true,
  countPosted: true,
  excludeRoles: [] as string[], // e.g. ["guest"] to make guests free
};

/** Billing enforcement: off unless BILLING_ENFORCE=1. Even then exempt organisations are never limited. */
export const billingEnforced = () => process.env.BILLING_ENFORCE === "1";

export const planByKey = (key: string): Plan => PLANS.find((p) => p.key === key) ?? PLANS[0]!;
