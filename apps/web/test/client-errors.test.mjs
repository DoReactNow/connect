import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cleanReport, errorFingerprint, isNoiseError, normalizeMessage, parseClientErrorReport, scrubExtra, scrubSecrets, topFrame, truncate } from "@connect/shared/client-errors";

describe("scrubSecrets (error reports never keep sign-in secrets)", () => {
  it("removes Bearer tokens, JWTs and Cookie / Authorization lines", () => {
    assert.equal(scrubSecrets("fetch failed: Authorization: Bearer abc.def-123_XYZ"), "fetch failed: Authorization: [redacted]");
    assert.equal(scrubSecrets("sent Bearer abcdefghij123 to api"), "sent Bearer [redacted] to api");
    assert.equal(scrubSecrets("bad token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.SflKxwRJSMeKKF2QT4fwpM"), "bad token [jwt]");
    assert.equal(scrubSecrets("headers: cookie: better-auth.session_token=abc; other=1"), "headers: cookie: [redacted]");
  });
  it("removes token= / code= / password= values in URLs and JSON", () => {
    assert.equal(scrubSecrets("https://app.jdconnect.in/invite?token=s3cr3t&x=1"), "https://app.jdconnect.in/invite?token=[redacted]&x=1");
    assert.equal(scrubSecrets("/api/auth/callback/google?code=4/0AY-abc&state=xyz"), "/api/auth/callback/google?code=[redacted]&state=xyz");
    assert.equal(scrubSecrets("better-auth.session_token=zzz"), "better-auth.session_token=[redacted]");
    assert.equal(scrubSecrets('body {"email":"a@b.co","password":"hunter2"}'), 'body {"email":"***@b.co","password":"[redacted]"}');
    assert.equal(scrubSecrets("{'access_token': 'abc'}"), "{'access_token': \"[redacted]\"}");
  });
  it("keeps only the domain of email addresses", () => {
    assert.equal(scrubSecrets("No account for lisa.grant+test@jdfusion.in"), "No account for ***@jdfusion.in");
  });
  it("removes long key-like strings but keeps normal text, paths and stack frames", () => {
    assert.equal(scrubSecrets("key ck_live_9f8e7d6c5b4a39281706f5e4d3c2b1a0ffeeddcc used"), "key [redacted] used");
    const frame = "at sendMessage (https://app.jdconnect.in/_next/static/chunks/app-1a2b3c4d5e6f7a8b.js:1:2345)";
    assert.equal(scrubSecrets(frame), frame);
    assert.equal(scrubSecrets("Cannot read properties of undefined (reading 'id')"), "Cannot read properties of undefined (reading 'id')");
    assert.equal(scrubSecrets('{"code":"no_org"}'), '{"code":"no_org"}'); // error codes in JSON stay readable
  });
  it("drops secret-looking keys from extra and scrubs its strings", () => {
    assert.deepEqual(scrubExtra({ componentStack: "in Chat (by a@b.in)", token: "x", authorization: "y", n: 3 }), { componentStack: "in Chat (by ***@b.in)", n: 3 });
    assert.equal(scrubExtra([1, 2]), null);
    assert.equal(scrubExtra({ password: "x" }), null);
    assert.equal(scrubExtra({ big: "x".repeat(900), big2: "y".repeat(900), big3: "z".repeat(900), big4: "w".repeat(900), big5: "v".repeat(900) }), null); // over 4 KB
  });
});

describe("parseClientErrorReport (POST /api/client-errors)", () => {
  it("accepts a normal report and cleans it", () => {
    const r = parseClientErrorReport({ source: "web", message: "Boom for x@y.com", stack: "Error: Boom\n    at a (b.js:1:2)", url: "https://app/x?code=1", release: "abc", platform: "Mozilla/5.0", extra: { digest: "123" }, unknown: 1 });
    assert.equal(r.ok, true);
    assert.equal(r.report.message, "Boom for ***@y.com");
    assert.equal(r.report.url, "https://app/x?code=[redacted]");
    assert.deepEqual(r.report.extra, { digest: "123" });
    assert.equal("unknown" in r.report, false);
  });
  it("rejects bad input", () => {
    assert.equal(parseClientErrorReport(null).ok, false);
    assert.equal(parseClientErrorReport([]).ok, false);
    assert.equal(parseClientErrorReport({ source: "server", message: "x" }).ok, false); // only the server writes "server"
    assert.equal(parseClientErrorReport({ source: "web", message: "" }).ok, false);
    assert.equal(parseClientErrorReport({ source: "web", message: "x", stack: 5 }).ok, false);
    assert.equal(parseClientErrorReport({ source: "web", message: "x", extra: "no" }).ok, false);
  });
  it("cuts message to 2 KB and stack to 16 KB", () => {
    const r = cleanReport({ source: "phone", message: "m ".repeat(5000), stack: "s ".repeat(20000) });
    assert.equal(r.message.length, 2048);
    assert.equal(r.stack.length, 16384);
    assert.equal(truncate("abcdef", 4), "abc…");
  });
});

describe("errorFingerprint (grouping)", () => {
  const stack = "TypeError: x is undefined\n    at openChat (https://app.jdconnect.in/_next/static/chunks/a.js?v=1:10:20)\n    at b (c.js:1:1)";
  it("is stable and ignores ids, numbers, host and line/column", () => {
    const a = errorFingerprint("web", "Lead 12345 not found", stack);
    const b = errorFingerprint("web", "Lead 67890 not found", stack.replace("10:20", "11:5").replace("app.jdconnect.in", "localhost:3600"));
    assert.equal(a, b);
    assert.match(a, /^[0-9a-f]{28}$/);
    assert.equal(normalizeMessage("chat 8c1f2a3b-1111-2222-3333-444455556666 gone"), "chat <id> gone");
  });
  it("differs by source, message and top frame", () => {
    const a = errorFingerprint("web", "Boom", stack);
    assert.notEqual(a, errorFingerprint("phone", "Boom", stack));
    assert.notEqual(a, errorFingerprint("web", "Bang", stack));
    assert.notEqual(a, errorFingerprint("web", "Boom", stack.replace("openChat", "closeChat")));
  });
  it("finds the top frame in V8, Safari/Firefox and Hermes stacks", () => {
    assert.equal(topFrame(stack), "at openChat (/_next/static/chunks/a.js)");
    assert.equal(topFrame("send@https://app.jdconnect.in/x.js:3:4\nother@y.js:1:1"), "send@/x.js");
    assert.equal(topFrame("Error: x\n    at anonymous (address at index.android.bundle:1:2345)"), "at anonymous (address at index.android.bundle)");
    assert.equal(topFrame(null), "");
  });
});

describe("isNoiseError", () => {
  it("ignores browser noise, extensions and aborted requests", () => {
    assert.equal(isNoiseError("ResizeObserver loop completed with undelivered notifications."), true);
    assert.equal(isNoiseError("Script error."), true);
    assert.equal(isNoiseError("x is undefined", "at y (chrome-extension://abc/content.js:1:1)"), true);
    assert.equal(isNoiseError("AbortError: The user aborted a request."), true);
    assert.equal(isNoiseError("TypeError: Failed to fetch"), true);
    assert.equal(isNoiseError("Load failed"), true);
    assert.equal(isNoiseError("NEXT_REDIRECT"), true);
  });
  it("keeps real errors", () => {
    assert.equal(isNoiseError("TypeError: Cannot read properties of undefined (reading 'id')"), false);
    assert.equal(isNoiseError("Failed to fetch the chat list: 500"), false);
  });
});
