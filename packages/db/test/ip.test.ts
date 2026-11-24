import { test } from "node:test";
import assert from "node:assert/strict";
import { decideIp, formatCidr, ipInCidr, normalizeIp, parseCidr } from "../src/access/ip";

test("cidr matching v4 + v6", () => {
  assert.equal(ipInCidr("203.0.113.9", parseCidr("203.0.113.0/24")!), true);
  assert.equal(ipInCidr("203.0.114.9", parseCidr("203.0.113.0/24")!), false);
  assert.equal(ipInCidr("::ffff:203.0.113.9", parseCidr("203.0.113.9")!), true);
  assert.equal(ipInCidr("2405:201:abcd::1", parseCidr("2405:201::/32")!), true);
  assert.equal(ipInCidr("2406:201::1", parseCidr("2405:201::/32")!), false);
  assert.equal(parseCidr("300.1.1.1"), null);
  assert.equal(parseCidr("1.2.3.4/33"), null);
  assert.equal(formatCidr(" 10.0.0.5 "), "10.0.0.5/32");
  assert.equal(normalizeIp("[::1]"), "::1");
});

test("policy decisions", () => {
  const office = { kind: "allow", cidr: "203.0.113.0/24", locationId: null, enabled: true };
  const noida = { kind: "allow", cidr: "198.51.100.0/24", locationId: "loc-noida", enabled: true };
  const bad = { kind: "block", cidr: "192.0.2.66", locationId: null, enabled: true, label: "abuse" };
  const policy = { ipMode: "allowlist", ipExemptRoles: ["owner"], ipExemptUserIds: [] };
  const staff = { userId: "u1", role: "member", locationId: null };
  assert.deepEqual(decideIp("203.0.113.5", policy, [office], staff), { allowed: true, reason: "allowed" });
  assert.equal(decideIp("8.8.8.8", policy, [office], staff).allowed, false);
  assert.equal(decideIp("8.8.8.8", policy, [office], { ...staff, role: "owner" }).allowed, true); // owners exempt
  assert.equal(decideIp("198.51.100.7", policy, [office, noida], { ...staff, locationId: "loc-noida" }).allowed, true);
  assert.equal(decideIp("198.51.100.7", policy, [office, noida], staff).allowed, false); // Noida rule only for Noida people
  assert.equal(decideIp("192.0.2.66", { ...policy, ipMode: "off" }, [bad], staff).allowed, false); // block always applies
  assert.equal(decideIp("192.0.2.67", { ...policy, ipMode: "off" }, [bad], staff).allowed, true);
  assert.equal(decideIp(null, policy, [office], staff).allowed, false);
  assert.equal(decideIp(null, { ...policy, ipMode: "off" }, [], staff).allowed, true);
});
