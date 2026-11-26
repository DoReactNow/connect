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

test("names need a first and a last name", async () => {
  const { fullNameProblem, joinName } = await import("@connect/shared");
  assert.equal(fullNameProblem("Ravi Kumar"), null);
  assert.equal(fullNameProblem("  Ananya   Iyer "), null);
  assert.equal(fullNameProblem("राहुल शर्मा"), null);
  assert.match(fullNameProblem("Priya") ?? "", /first and last/);
  assert.match(fullNameProblem("") ?? "", /first and last/);
  assert.match(fullNameProblem("ravi@x.com") ?? "", /not an email/);
  assert.equal(joinName(" Ravi ", " Kumar "), "Ravi Kumar");
});

test("free and throwaway email providers are spotted; company domains aren't", async () => {
  const { isFreeEmail } = await import("@connect/shared");
  for (const e of ["a@gmail.com", "b@Yahoo.co.in", "c@outlook.com", "d@hotmail.fr", "e@icloud.com", "f@mailinator.com", "g@rediffmail.com"]) assert.equal(isFreeEmail(e), true, e);
  for (const e of ["ravi@jdfusion.in", "ed@tagoreautoparts.com", "x@acmetraders.in", "y@google.com"]) assert.equal(isFreeEmail(e), false, e);
});
