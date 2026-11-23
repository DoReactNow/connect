/** Cleaning incoming lead fields. */

export function normalizePhone(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  if (raw.trim().startsWith("+") && digits.length >= 8 && digits.length <= 15) return `+${digits}`;
  return null;
}

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const e = raw.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
}

function luhn(d: string): boolean {
  let sum = 0;
  let dbl = false;
  for (let i = d.length - 1; i >= 0; i--) {
    let n = Number(d[i]);
    if (dbl) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

/** Remove anything that looks like card data from free text (defence in depth — sites must not send it). */
export function scrubCardData(text: string | null | undefined): string | null {
  if (!text) return text ?? null;
  let t = text.replace(/\b(?:\d[ -]?){13,19}\b/g, (m) => (luhn(m.replace(/\D/g, "")) ? "[card number removed]" : m));
  t = t
    .split("\n")
    .filter((line) => !/\b(cvv|cvc|cvv2|security code|card ?number|exp(iry|iration)?\s*(date)?\s*[:=])/i.test(line))
    .join("\n");
  return t.trim() || null;
}

const CARD_KEY = /(card|cvv|cvc|pan|exp(iry|iration)?(month|year)?|security.?code)/i;

/** Drop card-ish keys from an object (shallow + nested). */
export function stripCardKeys<T>(obj: T): T {
  if (Array.isArray(obj)) return obj.map(stripCardKeys) as T;
  if (obj && typeof obj === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (CARD_KEY.test(k)) continue;
      out[k] = stripCardKeys(v);
    }
    return out as T;
  }
  return obj;
}

export function clip(s: unknown, max: number): string | null {
  if (typeof s !== "string") return null;
  const t = s.trim();
  return t ? t.slice(0, max) : null;
}
