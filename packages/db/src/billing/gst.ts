/** GST maths, Indian financial years and invoice numbers. Pure functions — no database. */
import { GST_RATE_PERCENT } from "./plans";

/** GST state codes (first two digits of a GSTIN). */
export const GST_STATES: Record<string, string> = {
  "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana",
  "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland",
  "14": "Manipur", "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal", "20": "Jharkhand",
  "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat", "26": "Dadra and Nagar Haveli and Daman and Diu",
  "27": "Maharashtra", "29": "Karnataka", "30": "Goa", "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry",
  "35": "Andaman and Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh", "97": "Other Territory",
};

/** "09", "9", "Uttar Pradesh", "uttar pradesh" or a GSTIN → "09". Unknown → null. */
export function stateCode(raw: string | null | undefined): string | null {
  const s = (raw ?? "").trim();
  if (!s) return null;
  if (/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/i.test(s)) return GST_STATES[s.slice(0, 2)] ? s.slice(0, 2) : null;
  if (/^\d{1,2}$/.test(s)) {
    const c = s.padStart(2, "0");
    return GST_STATES[c] ? c : null;
  }
  const hit = Object.entries(GST_STATES).find(([, n]) => n.toLowerCase() === s.toLowerCase());
  return hit?.[0] ?? null;
}

export const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export interface GstBreakup {
  subtotalPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalPaise: number;
  intraState: boolean;
}

/** Half-up rounding to the nearest paisa of (amount × percent / 100), in integers. */
export const pct = (paise: number, percent: number) => Math.floor((paise * percent * 2 + 100) / 200);

/**
 * Same state (seller = place of supply) → CGST + SGST, half the rate each; otherwise IGST.
 * Unknown buyer state → treated as the seller's state (B2C supply without an address: place of supply = supplier).
 */
export function computeGst(subtotalPaise: number, sellerState: string | null, buyerState: string | null, ratePercent = GST_RATE_PERCENT): GstBreakup {
  if (!Number.isInteger(subtotalPaise) || subtotalPaise < 0) throw new Error("subtotal must be whole paise");
  const seller = stateCode(sellerState);
  const buyer = stateCode(buyerState) ?? seller;
  const intraState = !seller || !buyer || seller === buyer;
  if (intraState) {
    const half = pct(subtotalPaise, ratePercent / 2);
    return { subtotalPaise, cgstPaise: half, sgstPaise: half, igstPaise: 0, totalPaise: subtotalPaise + 2 * half, intraState };
  }
  const igst = pct(subtotalPaise, ratePercent);
  return { subtotalPaise, cgstPaise: 0, sgstPaise: 0, igstPaise: igst, totalPaise: subtotalPaise + igst, intraState };
}

/** Date parts in India time. */
function ist(d: Date) {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
  const get = (t: string) => Number(p.find((x) => x.type === t)!.value);
  return { y: get("year"), m: get("month"), d: get("day") };
}

/** Indian financial year (1 April – 31 March, India time): 2026-11-24 → "2026-27", 2027-03-31 → "2026-27". */
export function financialYear(d: Date): string {
  const { y, m } = ist(d);
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

/** Invoice number: PREFIX/FY/0001 — at most 16 characters, unique per financial year (GST rule 46). */
export function invoiceNumber(prefix: string, fy: string, seq: number): string {
  const n = `${prefix}/${fy}/${String(seq).padStart(4, "0")}`;
  if (n.length > 16) throw new Error("Invoice number longer than 16 characters — use a shorter BILLING_INVOICE_PREFIX");
  return n;
}

/** Billing month in India time: "2026-11". */
export const billingMonth = (d: Date) => {
  const { y, m } = ist(d);
  return `${y}-${String(m).padStart(2, "0")}`;
};

export const previousMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
};

/** First and last calendar day of a billing month ("2026-11" → 2026-11-01 … 2026-11-30). */
export function monthRange(month: string) {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { start: `${month}-01`, end: `${month}-${String(last).padStart(2, "0")}` };
}

/** UTC instants that bound an India-time month — for "posted during the month" queries. */
export function monthBoundsUtc(month: string) {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const off = 5.5 * 3600_000;
  return { from: new Date(Date.UTC(y, m - 1, 1) - off), to: new Date(Date.UTC(y, m, 1) - off) };
}

/** ₹7,384.00 */
export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
function under1000(n: number): string {
  const h = Math.floor(n / 100), r = n % 100;
  const rest = r < 20 ? ONES[r]! : `${TENS[Math.floor(r / 10)]}${r % 10 ? "-" + ONES[r % 10] : ""}`;
  return [h ? `${ONES[h]} Hundred` : "", rest].filter(Boolean).join(" ");
}
/** Indian numbering in words (lakh, crore): 738400 paise → "Rupees Seven Thousand Three Hundred Eighty-Four Only". */
export function amountInWords(paise: number): string {
  const r = Math.floor(paise / 100), p = paise % 100;
  const parts: string[] = [];
  let n = r;
  const crore = Math.floor(n / 1e7); n %= 1e7;
  const lakh = Math.floor(n / 1e5); n %= 1e5;
  const thousand = Math.floor(n / 1e3); n %= 1e3;
  if (crore) parts.push(`${under1000(crore)} Crore`);
  if (lakh) parts.push(`${under1000(lakh)} Lakh`);
  if (thousand) parts.push(`${under1000(thousand)} Thousand`);
  if (n) parts.push(under1000(n));
  const words = parts.join(" ") || "Zero";
  return `Rupees ${words}${p ? ` and ${under1000(p)} Paise` : ""} Only`;
}
