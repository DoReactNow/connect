import { test } from "node:test";
import assert from "node:assert/strict";
import { assertPublicUrl, isPrivateIp } from "@connect/shared/net";

test("private / reserved addresses are refused (webhooks, lead sync, link previews)", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.70.0.1", "0.0.0.0", "::1", "::", "::ffff:127.0.0.1", "::ffff:7f00:1", "fd00::1", "fe80::1", "64:ff9b::a00:1", "not-an-ip"])
    assert.equal(isPrivateIp(ip), true, ip);
  for (const ip of ["8.8.8.8", "1.1.1.1", "2606:4700::1111"]) assert.equal(isPrivateIp(ip), false, ip);
});

test("assertPublicUrl: scheme, credentials, local names and IP literals", async () => {
  for (const u of ["ftp://example.com/", "https://user:pw@example.com/", "http://localhost/", "https://connect-app-db/", "https://x.internal/", "https://127.0.0.1/", "https://[::1]/", "https://169.254.169.254/latest"])
    await assert.rejects(assertPublicUrl(new URL(u)), u);
  await assertPublicUrl(new URL("https://8.8.8.8/"));
  await assert.rejects(assertPublicUrl(new URL("https://8.8.8.8:8443/"), { ports: ["80", "443"] }));
});
