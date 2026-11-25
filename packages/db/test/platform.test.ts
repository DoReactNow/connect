/** Who may open /platform (no database needed). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { isPlatformAdmin, platformAdminEmails } from "../src/platform";

test("PLATFORM_ADMIN_EMAILS wins; SEED_OWNER_EMAIL is the fallback; nobody when both are empty", () => {
  assert.deepEqual(platformAdminEmails({ PLATFORM_ADMIN_EMAILS: " Amit@JDFusion.in , ops@x.in ", SEED_OWNER_EMAIL: "other@x.in" }), ["amit@jdfusion.in", "ops@x.in"]);
  assert.equal(isPlatformAdmin("AMIT@jdfusion.in", { PLATFORM_ADMIN_EMAILS: "amit@jdfusion.in" }), true);
  assert.equal(isPlatformAdmin("karan@jdfusion.in", { PLATFORM_ADMIN_EMAILS: "amit@jdfusion.in" }), false);
  assert.equal(isPlatformAdmin("owner@x.in", { SEED_OWNER_EMAIL: "owner@x.in" }), true);
  assert.equal(isPlatformAdmin("owner@x.in", {}), false);
  assert.equal(isPlatformAdmin(null, { PLATFORM_ADMIN_EMAILS: "a@b.in" }), false);
});
