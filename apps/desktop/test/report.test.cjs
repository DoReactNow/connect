// pnpm --filter @connect/desktop test — crash reports (src/report.ts)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { describeError, pageUrl, ReportGate, reportBody, reportKey } = require("../dist/report.js");

test("the same error goes out once per 10 minutes", () => {
  const g = new ReportGate();
  const t = 1_000_000;
  assert.equal(g.allow("a", t), true);
  assert.equal(g.allow("a", t + 60_000), false);
  assert.equal(g.allow("b", t + 60_000), true);
  assert.equal(g.allow("a", t + 10 * 60_000), true);
});

test("at most 20 reports an hour", () => {
  const g = new ReportGate();
  const t = 5_000_000;
  for (let i = 0; i < 20; i++) assert.equal(g.allow(`e${i}`, t + i), true);
  assert.equal(g.allow("e20", t + 30), false);
  assert.equal(g.allow("e21", t + 3600_000), true);
});

test("report body for /api/client-errors", () => {
  const err = new TypeError("x is undefined");
  const d = describeError(err);
  assert.equal(d.message, "TypeError: x is undefined");
  assert.ok(d.stack.includes("x is undefined"));
  assert.equal(describeError("plain").message, "plain");
  assert.equal(describeError({ a: 1 }).message, '{"a":1}');
  const key1 = reportKey({ kind: "uncaughtException", ...d });
  assert.equal(key1, reportKey({ kind: "uncaughtException", ...d }));
  assert.notEqual(key1, reportKey({ kind: "unhandledRejection", ...d }));
  const b = reportBody({ kind: "render-process-gone", message: "Page stopped: crashed", url: "https://app.jdconnect.in/chat/1", extra: { reason: "crashed", exitCode: 5 } }, "0.4.0", "win32 10.0.22631 x64");
  assert.deepEqual(b, { source: "desktop", message: "Page stopped: crashed", url: "https://app.jdconnect.in/chat/1", release: "0.4.0", platform: "win32 10.0.22631 x64", extra: { kind: "render-process-gone", reason: "crashed", exitCode: 5 } });
  assert.equal(pageUrl("https://app.jdconnect.in/sign-in/verify?email=a%40b.com#x"), "https://app.jdconnect.in/sign-in/verify");
  assert.equal(pageUrl("not a url"), null);
});
