// pnpm --filter @connect/desktop test
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { deepLinkToPath, safePath } = require("../dist/links.js");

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
