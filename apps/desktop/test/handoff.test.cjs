// pnpm --filter @connect/desktop test — browser sign-in hand-off (src/handoff.ts)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { challengeOf, handoffCode, handoffUrl, newSecret, nextFrom, providerFor } = require("../dist/handoff.js");

const ORIGIN = "https://app.jdconnect.in";

test("secret is 32 random bytes (base64url) and the challenge is its sha256", () => {
  const a = newSecret();
  const b = newSecret();
  assert.match(a, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(a, b);
  assert.equal(challengeOf(a), createHash("sha256").update(a).digest("base64url"));
  assert.match(challengeOf(a), /^[A-Za-z0-9_-]{43}$/);
  // RFC 7636 appendix B example (same S256 rule)
  assert.equal(challengeOf("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
});

test("Google / Microsoft / SSO from our sign-in pages hand off to the browser", () => {
  const signIn = `${ORIGIN}/sign-in?next=%2Finvite%2Fabc`;
  assert.equal(providerFor("https://accounts.google.com/o/oauth2/v2/auth?x=1", signIn, ORIGIN), "google");
  assert.equal(providerFor("https://login.microsoftonline.com/common/oauth2/v2.0/authorize", `${ORIGIN}/sign-up`, ORIGIN), "microsoft");
  assert.equal(providerFor("https://idp.example.com/saml", `${ORIGIN}/sign-in`, ORIGIN), "sso");
  // Not from a sign-in page, not https, or our own site: normal link rules
  assert.equal(providerFor("https://accounts.google.com/x", `${ORIGIN}/chat/1`, ORIGIN), null);
  assert.equal(providerFor("http://accounts.google.com/x", signIn, ORIGIN), null);
  assert.equal(providerFor(`${ORIGIN}/sign-in/verify`, signIn, ORIGIN), null);
  assert.equal(providerFor("https://accounts.google.com/x", "file:///static/offline.html", ORIGIN), null);
  assert.equal(providerFor("https://accounts.google.com/x", `${ORIGIN}/sign-inx`, ORIGIN), null);
});

test("where to land: the sign-in page's next, /start after sign-up, never another site", () => {
  assert.equal(nextFrom(`${ORIGIN}/sign-in?next=%2Finvite%2Fabc`), "/invite/abc");
  assert.equal(nextFrom(`${ORIGIN}/sign-up`), "/start");
  assert.equal(nextFrom(`${ORIGIN}/sign-in`), "/");
  assert.equal(nextFrom(`${ORIGIN}/sign-in?next=%2F%2Fevil.com`), "/");
  assert.equal(nextFrom(`${ORIGIN}/sign-in?next=https%3A%2F%2Fevil.com`), "/");
  assert.equal(nextFrom(`${ORIGIN}/sign-in?next=%2F%5Cevil.com`), "/");
});

test("browser page address carries provider, challenge and next — never the secret", () => {
  const secret = newSecret();
  const u = new URL(handoffUrl(ORIGIN, "google", challengeOf(secret), "/invite/abc"));
  assert.equal(u.origin, ORIGIN);
  assert.equal(u.pathname, "/desktop/sign-in");
  assert.equal(u.searchParams.get("provider"), "google");
  assert.equal(u.searchParams.get("challenge"), challengeOf(secret));
  assert.equal(u.searchParams.get("next"), "/invite/abc");
  assert.ok(!u.toString().includes(secret));
  assert.equal(new URL(handoffUrl(ORIGIN, "sso", "c", "//evil.com")).searchParams.get("next"), "/");
});

test("connect://auth?code=… is recognised; anything else is not a hand-off", () => {
  const code = "a".repeat(43);
  assert.equal(handoffCode(`connect://auth?code=${code}`), code);
  assert.equal(handoffCode(`connect://auth/?code=${code}`), code);
  assert.equal(handoffCode("connect://auth?code=short"), null);
  assert.equal(handoffCode(`connect://auth?code=${code}%22%3E`), null);
  assert.equal(handoffCode(`connect://chat/1?code=${code}`), null);
  assert.equal(handoffCode(`https://auth?code=${code}`), null);
  assert.equal(handoffCode("not a link"), null);
});
