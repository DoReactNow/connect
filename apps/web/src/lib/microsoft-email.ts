/** True only when Microsoft vouches for the email claim (domain-verified tenant, or a verified primary/secondary address). */
export function microsoftEmailVerified(p: Record<string, unknown>): boolean {
  const email = typeof p.email === "string" ? p.email.toLowerCase() : "";
  if (!email) return false;
  const yes = (v: unknown) => v === true || v === "true" || v === 1 || v === "1";
  if (yes(p.email_verified) || yes(p.xms_edov)) return true;
  const list = (v: unknown) => (Array.isArray(v) ? v : typeof v === "string" ? [v] : []).map((x) => String(x).toLowerCase());
  return list(p.verified_primary_email).includes(email) || list(p.verified_secondary_email).includes(email);
}
