import { amountInWords, GST_RATE_PERCENT, GST_STATES, planByKey, rupees, SAC_CODE } from "@connect/db/billing";
import { invoiceForViewer } from "@/lib/billing";

export const dynamic = "force-dynamic";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const stateName = (c: string | null | undefined) => (c ? `${GST_STATES[c] ?? "?"} (${c})` : "—");
const d = (x: Date | string) => new Date(x).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

/** Printable GST tax invoice (open → Print → Save as PDF). Owners and admins of the organisation only. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const v = await invoiceForViewer(id);
  if (!v) return new Response("Not found", { status: 404 });
  const i = v.inv;
  const s = i.seller, b = i.buyer;
  const plan = planByKey(i.plan);
  const intra = i.igstPaise === 0;
  const half = GST_RATE_PERCENT / 2;
  const taxRows = intra
    ? `<tr><td colspan="4">CGST @ ${half}%</td><td class="r">${rupees(i.cgstPaise)}</td></tr><tr><td colspan="4">SGST @ ${half}%</td><td class="r">${rupees(i.sgstPaise)}</td></tr>`
    : `<tr><td colspan="4">IGST @ ${GST_RATE_PERCENT}%</td><td class="r">${rupees(i.igstPaise)}</td></tr>`;

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Tax invoice ${esc(i.number)}</title>
<style>
  :root{color-scheme:light}
  body{font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;margin:0;padding:24px;background:Canvas;color:CanvasText}
  .page{max-width:780px;margin:0 auto}
  h1{font-size:22px;margin:0 0 4px} .muted{opacity:.7} .r{text-align:right}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:16px 0}
  .box{border:1px solid color-mix(in srgb,CanvasText 25%,transparent);border-radius:8px;padding:12px}
  table{width:100%;border-collapse:collapse;margin-top:8px} th,td{padding:8px;border-bottom:1px solid color-mix(in srgb,CanvasText 18%,transparent);text-align:left}
  th{font-size:12px;opacity:.75} .total td{font-weight:700;border-bottom:0;font-size:16px}
  .test{display:inline-block;padding:2px 8px;border:1px solid;border-radius:99px;font-size:12px;margin-left:8px}
  button{font:inherit;padding:8px 14px;border-radius:6px;border:1px solid;background:transparent;color:inherit;cursor:pointer}
  @media print{button{display:none}body{padding:0}}
  @media (max-width:600px){.grid{grid-template-columns:1fr}}
</style></head><body><div class="page">
<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px">
  <div><h1>Tax invoice${i.test ? '<span class="test">TEST</span>' : ""}${i.status === "paid" ? '<span class="test">PAID</span>' : ""}</h1>
  <div class="muted">Invoice no. <b>${esc(i.number)}</b> · Date ${d(i.issuedAt)} · Period ${d(i.periodStart)} – ${d(i.periodEnd)}</div></div>
  <button onclick="window.print()">Print / Save PDF</button>
</div>
<div class="grid">
  <div class="box"><div class="muted">Supplier</div><b>${esc(s.legalName)}</b><br>${esc(s.address)}<br>GSTIN ${esc(s.gstin)}<br>State ${esc(stateName(s.stateCode))}</div>
  <div class="box"><div class="muted">Bill to</div><b>${esc(b.legalName)}</b><br>${esc(b.address ?? "")}<br>${b.gstin ? `GSTIN ${esc(b.gstin)}<br>` : "Unregistered (no GSTIN)<br>"}Place of supply ${esc(stateName(i.placeOfSupply))}</div>
</div>
<table>
  <thead><tr><th>Description</th><th>SAC</th><th class="r">Qty (active people)</th><th class="r">Rate</th><th class="r">Taxable value</th></tr></thead>
  <tbody>
    <tr><td>JD Connect ${esc(plan.name)} plan — subscription, ${esc(d(i.periodStart))} to ${esc(d(i.periodEnd))}</td><td>${SAC_CODE}</td><td class="r">${i.activeUsers}</td><td class="r">${rupees(i.unitPricePaise)}</td><td class="r">${rupees(i.subtotalPaise)}</td></tr>
    ${taxRows}
    <tr class="total"><td colspan="4">Total</td><td class="r">${rupees(i.totalPaise)}</td></tr>
  </tbody>
</table>
<p><b>Amount in words:</b> ${esc(amountInWords(i.totalPaise))}</p>
<p class="muted">Tax payable on reverse charge: No. ${i.status === "paid" && i.paidAt ? `Paid ${d(i.paidAt)}${i.razorpayPaymentId ? ` · Razorpay ${esc(i.razorpayPaymentId)}` : ""}.` : "Payment due within 15 days."}<br>This is a computer-generated invoice and needs no signature.</p>
</div></body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self'" } });
}
