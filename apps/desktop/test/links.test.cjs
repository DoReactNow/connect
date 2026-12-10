// pnpm --filter @connect/desktop test
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { brandTitle, deepLinkToPath, safePath } = require("../dist/links.js");

test("window titles use the app's name JD Connect (0.4.0)", () => {
  assert.equal(brandTitle("Connect — #product-launch", "JD Connect"), "JD Connect — #product-launch");
  assert.equal(brandTitle("Connect", "JD Connect"), "JD Connect");
  assert.equal(brandTitle("", "JD Connect"), "JD Connect");
  assert.equal(brandTitle("JD Connect — Tasks", "JD Connect"), "JD Connect — Tasks");
  assert.equal(brandTitle("Q3 report.pdf", "JD Connect"), "Q3 report.pdf");
  assert.equal(brandTitle("Connected people", "JD Connect"), "Connected people");
});

test("connect:// links become paths on the Connect site", () => {
  assert.equal(deepLinkToPath("connect://chat/4744e000-7ec9-4347-b191-4aa327df1d78"), "/chat/4744e000-7ec9-4347-b191-4aa327df1d78");
  assert.equal(deepLinkToPath("connect://tasks?t=JD-12"), "/tasks?t=JD-12");
  assert.equal(deepLinkToPath("connect://tasks/?t=JD-12"), "/tasks?t=JD-12");
  assert.equal(deepLinkToPath("connect://open?path=/leads"), "/leads");
  assert.equal(deepLinkToPath("connect://leads/"), "/leads");
});

test("links can't point the window at another site", () => {
  assert.equal(deepLinkToPath("connect://open?path=//evil.example.com"), null);
  assert.equal(deepLinkToPath("connect://open?path=https://evil.example.com"), null);
  assert.equal(deepLinkToPath("connect://open?path=/\\evil.example.com"), null);
  assert.equal(deepLinkToPath("https://app.jdconnect.in/chat"), null);
  assert.equal(deepLinkToPath("not a url"), null);
  assert.equal(safePath("/chat/1"), "/chat/1");
  assert.equal(safePath("//x.com"), null);
  assert.equal(safePath("https://x.com"), null);
});
