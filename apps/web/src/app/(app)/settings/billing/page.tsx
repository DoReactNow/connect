import { redirect } from "next/navigation";
import { count, eq } from "drizzle-orm";
import { getDb, isAdminRole, schema } from "@connect/db";
import {
  billingMonth, billingEnforced, getOrgBilling, sellerDetails, GST_RATE_PERCENT, GST_STATES, listInvoices, PLANS, planByKey, quoteMonth, razorpayConfig, rupees, YEARLY_MONTHS_CHARGED,
} from "@connect/db/billing";
import { ActionButton, ActionForm } from "@/components/action-form";
import { PageHead, Pill } from "@/components/settings-ui";
import { btn, card, field } from "@/components/ui";
import { requireOrg } from "@/lib/session";
import { issueLastMonth, saveBillingEntity, setPlan } from "../billing-actions";
import { PayButton } from "./pay-button";

export const dynamic = "force-dynamic";

const monthName = (ym: string) => new Date(`${ym}-15T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });
const rs = (paise: number) => rupees(paise).replace(/\.00$/, "");

export default async function BillingPage() {
  const { org, role } = await requireOrg();
  if (!isAdminRole(role)) redirect("/settings/profile");
  const owner = role === "owner";
  const db = getDb();
  const b = await getOrgBilling(db, org.id);
  const plan = planByKey(b.plan);
  const month = billingMonth(new Date());
  const [quote, invoices, [members]] = await Promise.all([
    quoteMonth(db, org.id, month, b),
    listInvoices(db, org.id),
    db.select({ n: count() }).from(schema.members).where(eq(schema.members.organizationId, org.id)),
  ]);
  // Who the bill counts so far this month (names for the "See who counts" list)
  const counted = quote.userIds.length
    ? await db
        .select({ id: schema.users.id, name: schema.users.name, email: schema.users.email, role: schema.members.role, deactivatedAt: schema.members.deactivatedAt })
        .from(schema.members)
        .innerJoin(schema.users, eq(schema.users.id, schema.members.userId))
        .where(eq(schema.members.organizationId, org.id))
        .then((rows) => rows.filter((r) => quote.userIds.includes(r.id)).sort((a, z) => (a.name || a.email).localeCompare(z.name || z.email)))
    : [];
  const rzp = razorpayConfig();
  const memberCount = members?.n ?? 0;

  return (
    <div className="flex flex-col gap-4">
      <PageHead title="Plan & billing" subtitle={owner ? "Owner only" : "Owner only · you can see it, the owner changes it"} />

      {b.exempt && (
        <p className="rounded-md bg-success-tint px-4 py-3 text-[14px] text-success">{org.name} is exempt from billing — nothing is charged and nothing is ever limited.</p>
      )}
      {!rzp && (
        <p className="rounded-md bg-info-tint px-4 py-3 text-[14px] text-info">Billing not set up — online payment is off until Razorpay keys are added. JD Connect keeps working as normal.</p>
      )}
      {!b.exempt && !sellerDetails().stateCode && (
        <p className="rounded-md bg-warn-tint px-4 py-3 text-[13px]">Seller details aren’t set on this server (BILLING_LEGAL_NAME, BILLING_GSTIN, BILLING_STATE, BILLING_ADDRESS) — invoices show placeholders and GST is worked out as same-state.</p>
      )}
      {rzp && !rzp.live &&<p className="rounded-md bg-warn-tint px-4 py-3 text-[13px]">Razorpay test mode — use Razorpay’s test cards or UPI id <code className="font-mono">success@razorpay</code>. No real money moves.</p>}

      <section className={`${card} rounded-2xl p-[22px]`}>
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2"><h2 className="text-[20px] font-bold">{plan.name}</h2><Pill tone="brand">Current plan</Pill></div>
            <div className="tnum mt-1 text-[14px] text-text2">
              {plan.pricePaise === null ? "Custom pricing" : <><strong className="text-[22px] text-text">{rs(plan.pricePaise)}</strong> / active person / month · billed {b.interval === "year" ? "yearly" : "monthly"}</>}
            </div>
            <div className="mt-3.5 flex flex-wrap gap-2">
              <a href="#plans" className={`${btn.secondary} h-9 px-3 text-[13px]`}>Change plan</a>
              {owner && plan.pricePaise !== null && plan.pricePaise > 0 && (
                <ActionButton action={setPlan.bind(null, plan.key, b.interval === "year" ? "month" : "year")} label={b.interval === "year" ? "Switch to monthly" : `Switch to yearly · pay ${YEARLY_MONTHS_CHARGED} of 12 months`} className={`${btn.ghost} h-9 px-3 text-[13px]`} />
              )}
            </div>
          </div>
          <div className="rounded-[14px] bg-success-tint p-4 lg:w-[340px] lg:flex-none">
            <div className="text-[13px] font-bold text-success">You only pay for {quote.activeUsers} of {memberCount} members</div>
            <div role="img" aria-label={`${quote.activeUsers} active of ${memberCount} members`} className="mt-2.5 mb-2 flex h-2.5 gap-0.5 overflow-hidden rounded">
              <span className="bg-success" style={{ width: `${memberCount ? Math.min(100, (quote.activeUsers / memberCount) * 100) : 0}%` }} />
              <span className="flex-1 bg-surface" />
            </div>
            <div className="tnum text-[12px] text-text">This month so far ({monthName(month)}): <strong>{rs(quote.subtotalPaise)}</strong> + {GST_RATE_PERCENT}% GST = <strong>{rs(quote.totalPaise)}</strong></div>
          </div>
        </div>
        <p className="mt-3 text-[12px] text-muted">Active = signed in to JD Connect (web, phone or desktop) or posted a message this month. People invited who never came are free. (Rule to be confirmed by Amit.)</p>
        {counted.length > 0 && (
          <details className="mt-2">
            <summary className="cursor-pointer text-[13px] font-semibold text-brand-text">See who counts ({counted.length})</summary>
            <ul className="mt-2 grid gap-x-6 gap-y-1 text-[13px] sm:grid-cols-2">
              {counted.map((p) => (
                <li key={p.id} className="flex min-w-0 items-baseline gap-2">
                  <span className="truncate font-semibold">{p.name || p.email}</span>
                  <span className="truncate text-text2">{p.email}</span>
                  {p.deactivatedAt && <span className="shrink-0 text-[12px] text-muted">· deactivated later</span>}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section id="plans" className={`${card} scroll-mt-4 rounded-2xl p-[22px]`}>
        <h2 className="text-[16px] font-bold">Compare plans</h2>
        <p className="text-[12px] text-muted">Prices exclude {GST_RATE_PERCENT}% GST. Placeholder prices — to be confirmed.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {PLANS.map((p) => {
            const current = p.key === plan.key;
            return (
              <div key={p.key} className={`flex flex-col gap-2 rounded-[14px] p-4 ${current ? "shadow-[inset_0_0_0_2px_var(--c-brand)]" : "shadow-[inset_0_0_0_1px_var(--c-border)]"}`}>
                <div className="text-[15px] font-bold">{p.name}</div>
                <div className="text-[20px] font-bold">{p.pricePaise === null ? "Custom" : rs(p.pricePaise)}{p.pricePaise ? <span className="text-[13px] font-normal text-text2"> /person/mo</span> : null}</div>
                <p className="text-[13px] text-text2">{p.blurb}</p>
                <div className="mt-auto">
                  {current ? (
                    <Pill tone="brand">Current</Pill>
                  ) : !p.selfServe ? (
                    <a className="text-[13px] font-semibold text-brand-text" href={`mailto:${process.env.SUPPORT_EMAIL || "support@jdconnect.in"}?subject=JD Connect%20Enterprise`}>Contact sales</a>
                  ) : owner ? (
                    <ActionButton action={setPlan.bind(null, p.key, b.interval)} label={(p.pricePaise ?? 0) < (plan.pricePaise ?? 0) ? "Downgrade" : "Upgrade"} confirm={`Move ${org.name} to ${p.name}?`} />
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
      <div className="min-w-0 xl:flex-[1.6]">
      <section className={`${card} rounded-2xl p-[22px]`}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-[16px] font-bold">Invoices</h2>
          {owner && <ActionButton action={issueLastMonth} label="Issue last month’s invoice" />}
        </div>
        <p className="text-[12px] text-muted">Invoices are issued on the 1st for the month before, for the people active in it.</p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-[14px]">
            <thead className="text-[12px] text-muted">
              <tr><th className="py-2 font-semibold">Invoice</th><th className="font-semibold">Period</th><th className="font-semibold">Active people</th><th className="font-semibold">Amount (incl. GST)</th><th className="font-semibold">Status</th><th /></tr>
            </thead>
            <tbody>
              {invoices.length === 0 && <tr><td colSpan={6} className="py-3 text-muted">No invoices yet.</td></tr>}
              {invoices.map((i) => (
                <tr key={i.id} className="border-t border-border">
                  <td className="py-2 font-mono text-[13px]">{i.number}{i.test ? <span className="ml-1 rounded bg-well px-1 text-[11px] text-muted">test</span> : null}</td>
                  <td>{monthName(i.periodStart.slice(0, 7))}</td>
                  <td>{i.activeUsers}</td>
                  <td>{rs(i.totalPaise)}</td>
                  <td><Pill tone={i.status === "paid" ? "success" : i.status === "void" ? "neutral" : "warning"}>{i.status === "paid" ? "Paid" : i.status === "void" ? "Void" : "Due"}</Pill></td>
                  <td className="flex flex-wrap items-center justify-end gap-3 py-2">
                    <a href={`/api/billing/invoices/${i.id}`} target="_blank" rel="noopener" className="text-[13px] font-semibold text-brand-text">GST invoice</a>
                    {i.status === "issued" && owner && rzp && <PayButton invoiceId={i.id} />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      </div>
      <section className={`${card} min-w-0 rounded-2xl p-[22px] xl:flex-1`}>
        <h2 className="text-[16px] font-bold">Payment method</h2>
        <div className="mt-2.5 flex items-center gap-3.5">
          <span className="flex h-8 w-12 flex-none items-center justify-center rounded-md bg-info text-[11px] font-extrabold text-on-brand">RZP</span>
          <div className="min-w-0 flex-1">
            <div className="text-[14px] font-semibold">{rzp ? "Pay each invoice online" : "Not set up yet"}</div>
            <div className="text-[12px] text-text2">{rzp ? "Via Razorpay — UPI, cards or netbanking" : "Payments are off until Razorpay is set up"}</div>
          </div>
        </div>
        <div className="mt-4 flex items-start gap-3 border-t border-border pt-3.5">
          <div className="min-w-0 flex-1"><div className="text-[12px] text-text2">Billing entity</div><div className="truncate text-[14px] font-semibold">{b.legalName ?? org.name}</div></div>
          <div className="min-w-0 flex-1"><div className="text-[12px] text-text2">GSTIN</div><div className="tnum truncate font-mono text-[14px] font-semibold">{b.gstin ?? "—"}</div></div>
        </div>
        {owner ? (
          <details className="group mt-2">
            <summary className={`${btn.ghost} h-8 cursor-pointer list-none px-2 text-[13px] group-open:hidden`}>Edit</summary>
            <p className="mt-1 text-[13px] text-text2">Printed on your GST invoices. Your state decides CGST + SGST (same state as us) or IGST.</p>
            <ActionForm action={saveBillingEntity} submitLabel="Save" className="mt-3 grid gap-3">
              <label className="flex flex-col gap-1 text-[13px] font-semibold">Legal name<input name="legalName" defaultValue={b.legalName ?? org.name} maxLength={200} className={`${field} h-9 text-[14px] font-normal`} /></label>
              <label className="flex flex-col gap-1 text-[13px] font-semibold">GSTIN (optional)<input name="gstin" defaultValue={b.gstin ?? ""} maxLength={15} placeholder="09AAACJ1234F1Z5" className={`${field} h-9 font-mono text-[14px] font-normal uppercase`} /></label>
              <label className="flex flex-col gap-1 text-[13px] font-semibold">State
                <select name="stateCode" defaultValue={b.stateCode ?? ""} className={`${field} h-9 text-[14px] font-normal`}>
                  <option value="">—</option>
                  {Object.entries(GST_STATES).map(([c, n]) => <option key={c} value={c}>{n} ({c})</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[13px] font-semibold">Billing email<input name="billingEmail" type="email" defaultValue={b.billingEmail ?? ""} maxLength={200} className={`${field} h-9 text-[14px] font-normal`} /></label>
              <label className="flex flex-col gap-1 text-[13px] font-semibold">Address<textarea name="address" defaultValue={b.address ?? ""} maxLength={500} rows={2} className={`${field} py-2 text-[14px] font-normal`} /></label>
            </ActionForm>
          </details>
        ) : null}
        {billingEnforced() && !b.exempt && <p className="mt-3 text-[12px] text-muted">Plan limits are switched on for this server.</p>}
      </section>
      </div>
    </div>
  );
}
