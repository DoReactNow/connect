/**
 * Invite link → invite id (phone parity C6, 2026-12-09). Accepts a full link from the invite email
 * (https://<site>/invite/<id>, with or without ?query / #hash / trailing slash) or just the id. Null when it isn't one.
 */
export function inviteIdFrom(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  const m = /\/invite\/([A-Za-z0-9_-]+)/.exec(s);
  if (m) return m[1] ?? null;
  return /^[A-Za-z0-9_-]{8,}$/.test(s) ? s : null;
}
