import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { microsoftEmailVerified } from "../src/lib/microsoft-email.ts";

describe("microsoftEmailVerified (nOAuth guard)", () => {
  it("rejects an email claim Microsoft doesn't vouch for", () => {
    assert.equal(microsoftEmailVerified({ email: "amit@jdfusion.in" }), false);
    assert.equal(microsoftEmailVerified({ email: "amit@jdfusion.in", xms_edov: false }), false);
    assert.equal(microsoftEmailVerified({ email: "amit@jdfusion.in", verified_primary_email: ["other@x.com"] }), false);
    assert.equal(microsoftEmailVerified({}), false);
  });
  it("accepts domain-verified or verified addresses", () => {
    assert.equal(microsoftEmailVerified({ email: "amit@jdfusion.in", xms_edov: true }), true);
    assert.equal(microsoftEmailVerified({ email: "Amit@JDFusion.in", verified_primary_email: ["amit@jdfusion.in"] }), true);
    assert.equal(microsoftEmailVerified({ email: "a@b.com", verified_secondary_email: "a@b.com" }), true);
    assert.equal(microsoftEmailVerified({ email: "a@b.com", email_verified: "true" }), true);
  });
});
