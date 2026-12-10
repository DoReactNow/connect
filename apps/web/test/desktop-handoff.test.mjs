import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { appLink, challengeOf, CODE_TTL_MS, codeExpiry, codeUsable, donePath, hashCode, isChallenge, isCode, newCode, parseProvider, safeNext, secretMatches, serializeCookie, signedCookieValue } from "../src/app/desktop/sign-in/handoff.ts";

const SECRET = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"; // RFC 7636 appendix B verifier
const CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

describe("desktop sign-in hand-off: challenge", () => {
  it("is base64url(sha256(secret)), same as the desktop app and PKCE S256", () => {
    assert.equal(challengeOf(SECRET), CHALLENGE);
    assert.equal(challengeOf(SECRET), createHash("sha256").update(SECRET).digest("base64url"));
    assert.ok(isChallenge(CHALLENGE));
  });
  it("only the right secret matches", () => {
    assert.equal(secretMatches(SECRET, CHALLENGE), true);
    assert.equal(secretMatches(SECRET.slice(0, -1) + "Y", CHALLENGE), false);
    assert.equal(secretMatches(CHALLENGE, CHALLENGE), false);
    assert.equal(secretMatches("", CHALLENGE), false);
    assert.equal(secretMatches(undefined, CHALLENGE), false);
    assert.equal(secretMatches({ toString: () => SECRET }, CHALLENGE), false);
    assert.equal(secretMatches(SECRET, "short"), false);
  });
  it("rejects malformed challenges and providers", () => {
    assert.equal(isChallenge("x".repeat(42)), false);
    assert.equal(isChallenge("x".repeat(44)), false);
    assert.equal(isChallenge("x".repeat(42) + "="), false);
    assert.equal(isChallenge(`${"x".repeat(40)}<a>`), false);
    assert.equal(parseProvider("google"), "google");
    assert.equal(parseProvider("microsoft"), "microsoft");
    assert.equal(parseProvider("sso"), "sso");
    assert.equal(parseProvider("github"), null);
    assert.equal(parseProvider(["google"]), null);
  });
});

describe("desktop sign-in hand-off: one-time code", () => {
  it("is random, URL-safe and stored only as a hash", () => {
    const a = newCode();
    const b = newCode();
    assert.notEqual(a, b);
    assert.ok(isCode(a));
    assert.equal(hashCode(a), createHash("sha256").update(a).digest("hex"));
    assert.notEqual(hashCode(a), a);
    assert.equal(appLink(a), `connect://auth?code=${a}`);
  });
  it("works for about a minute and only once", () => {
    const now = Date.UTC(2026, 11, 10, 12, 0, 0);
    const expiresAt = codeExpiry(now);
    assert.equal(expiresAt.getTime() - now, CODE_TTL_MS);
    assert.ok(CODE_TTL_MS <= 120_000);
    assert.equal(codeUsable({ expiresAt, usedAt: null }, now), true);
    assert.equal(codeUsable({ expiresAt, usedAt: null }, now + CODE_TTL_MS - 1), true);
    assert.equal(codeUsable({ expiresAt, usedAt: null }, now + CODE_TTL_MS), false);
    assert.equal(codeUsable({ expiresAt, usedAt: new Date(now) }, now), false);
  });
});

describe("desktop sign-in hand-off: paths and cookie", () => {
  it("next stays on this site", () => {
    assert.equal(safeNext("/invite/abc"), "/invite/abc");
    assert.equal(safeNext("//evil.com"), "/");
    assert.equal(safeNext("https://evil.com"), "/");
    assert.equal(safeNext("/\\evil.com"), "/");
    assert.equal(safeNext(undefined), "/");
    const u = new URL(donePath(CHALLENGE, "//evil.com"), "https://app.jdconnect.in");
    assert.equal(u.pathname, "/desktop/sign-in/done");
    assert.equal(u.searchParams.get("challenge"), CHALLENGE);
    assert.equal(u.searchParams.get("next"), "/");
  });
  it("signs the session cookie like Better Auth (token.base64 HMAC-SHA256, URL-encoded)", () => {
    const v = signedCookieValue("tok123", "s3cret");
    const sig = createHmac("sha256", "s3cret").update("tok123").digest("base64");
    assert.equal(decodeURIComponent(v), `tok123.${sig}`);
    const c = serializeCookie("__Secure-better-auth.session_token", v, { maxAge: 2592000, path: "/", httpOnly: true, sameSite: "lax" });
    assert.match(c, /^__Secure-better-auth\.session_token=tok123\.[^;]+; Max-Age=2592000; Path=\/; HttpOnly; Secure; SameSite=Lax$/);
  });
});
