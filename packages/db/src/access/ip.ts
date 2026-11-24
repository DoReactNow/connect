/** IP access control (decision 7): allow-list / block-list per organisation or location. Pure functions. */
import { isIP } from "node:net";

function v4ToBig(ip: string): bigint {
  return ip.split(".").reduce((a, o) => (a << 8n) + BigInt(Number(o)), 0n);
}
function v6ToBig(ip: string): bigint {
  let s = ip.toLowerCase();
  const v4tail = s.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (v4tail) {
    const n = v4ToBig(v4tail[1]!);
    s = s.replace(v4tail[1]!, `${((n >> 16n) & 0xffffn).toString(16)}:${(n & 0xffffn).toString(16)}`);
  }
  const [head, tail] = s.split("::") as [string, string | undefined];
  const h = head ? head.split(":") : [];
  const t = tail !== undefined ? (tail ? tail.split(":") : []) : [];
  const fill = tail !== undefined ? 8 - h.length - t.length : 0;
  const parts = [...h, ...Array(fill).fill("0"), ...t];
  return parts.reduce((a, p) => (a << 16n) + BigInt(parseInt(p || "0", 16)), 0n);
}

export interface Cidr {
  v: 4 | 6;
  base: bigint;
  bits: number;
}

/** Normalise a client address: strip IPv6-mapped IPv4 (::ffff:1.2.3.4) and brackets. */
export function normalizeIp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let ip = raw.trim().replace(/^\[|\]$/g, "");
  if (/^::ffff:\d+\.\d+\.\d+\.\d+$/i.test(ip)) ip = ip.slice(7);
  return isIP(ip) ? ip : null;
}

export function parseCidr(raw: string): Cidr | null {
  const [addr, bitsStr] = raw.trim().split("/") as [string, string | undefined];
  const ip = normalizeIp(addr);
  if (!ip) return null;
  const v = isIP(ip) as 4 | 6;
  const max = v === 4 ? 32 : 128;
  const bits = bitsStr === undefined ? max : Number(bitsStr);
  if (!Number.isInteger(bits) || bits < 0 || bits > max) return null;
  const n = v === 4 ? v4ToBig(ip) : v6ToBig(ip);
  const mask = bits === 0 ? 0n : ((1n << BigInt(bits)) - 1n) << BigInt(max - bits);
  return { v, base: n & mask, bits };
}

export function ipInCidr(ipRaw: string, cidr: Cidr): boolean {
  const ip = normalizeIp(ipRaw);
  if (!ip || isIP(ip) !== cidr.v) return false;
  const max = cidr.v === 4 ? 32 : 128;
  const n = cidr.v === 4 ? v4ToBig(ip) : v6ToBig(ip);
  const mask = cidr.bits === 0 ? 0n : ((1n << BigInt(cidr.bits)) - 1n) << BigInt(max - cidr.bits);
  return (n & mask) === cidr.base;
}

/** Canonical text for display / storage ("203.0.113.0/24"). */
export function formatCidr(raw: string): string | null {
  const c = parseCidr(raw);
  if (!c) return null;
  const ip = normalizeIp(raw.split("/")[0]!)!;
  return `${ip}/${c.bits}`;
}

export interface IpRuleLike {
  kind: "allow" | "block" | string;
  cidr: string;
  locationId: string | null;
  enabled: boolean;
  label?: string | null;
}
export interface IpPolicy {
  ipMode: "off" | "allowlist" | string;
  ipExemptRoles: string[];
  ipExemptUserIds: string[];
}

export type IpDecision = { allowed: true; reason: "off" | "exempt" | "allowed" | "no-rules-for-location" } | { allowed: false; reason: "blocked" | "not-allowed" | "unknown-ip"; rule?: string | null };

/**
 * Block rules always apply (except to exempt people). With allow-list mode on, a person must match an allow rule
 * for the whole organisation or for their own location. Owners are exempt unless removed (never all owners: callers
 * keep at least the 'owner' role exempt when saving).
 */
export function decideIp(ipRaw: string | null, policy: IpPolicy, rules: IpRuleLike[], who: { userId: string; role: string; locationId: string | null }): IpDecision {
  if (policy.ipExemptRoles.includes(who.role) || policy.ipExemptUserIds.includes(who.userId)) return { allowed: true, reason: "exempt" };
  const active = rules.filter((r) => r.enabled && (!r.locationId || r.locationId === who.locationId));
  const ip = normalizeIp(ipRaw);
  if (!ip) return policy.ipMode === "allowlist" || active.some((r) => r.kind === "block") ? { allowed: false, reason: "unknown-ip" } : { allowed: true, reason: "off" };
  for (const r of active) {
    if (r.kind !== "block") continue;
    const c = parseCidr(r.cidr);
    if (c && ipInCidr(ip, c)) return { allowed: false, reason: "blocked", rule: r.label ?? r.cidr };
  }
  if (policy.ipMode !== "allowlist") return { allowed: true, reason: "off" };
  const allows = active.filter((r) => r.kind === "allow");
  if (!allows.length) return { allowed: false, reason: "not-allowed" };
  for (const r of allows) {
    const c = parseCidr(r.cidr);
    if (c && ipInCidr(ip, c)) return { allowed: true, reason: "allowed" };
  }
  return { allowed: false, reason: "not-allowed" };
}
