// pnpm --filter @connect/desktop test
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { appUrlFrom, navigationFor, offlineWait, permissionAllowed, senderAllowed, spellChoices, windowStateToSave } = require("../dist/policy.js");

const ORIGIN = "https://app.jdconnect.in";

test("an installed app ignores --url= and CONNECT_URL", () => {
  assert.equal(appUrlFrom(true, { CONNECT_URL: "https://evil.example.com" }, ["x", "--url=https://evil.example.com"]).origin, ORIGIN);
  assert.equal(appUrlFrom(true, {}, []).origin, ORIGIN);
  assert.equal(appUrlFrom(false, { CONNECT_URL: "http://localhost:3000" }, []).origin, "http://localhost:3000");
  assert.equal(appUrlFrom(false, {}, ["x", "--url=http://localhost:3001"]).origin, "http://localhost:3001");
  assert.equal(appUrlFrom(false, {}, []).origin, ORIGIN);
});

test("IPC: only the expected pages", () => {
  assert.equal(senderAllowed(7, [7]), true);
  assert.equal(senderAllowed(7, [3, null, 7]), true);
  assert.equal(senderAllowed(7, [3]), false);
  assert.equal(senderAllowed(7, [null, undefined]), false);
  assert.equal(senderAllowed(7, []), false);
});

test("permissions only for the Connect site and only the allowed ones", () => {
  assert.equal(permissionAllowed("notifications", `${ORIGIN}/chat`, ORIGIN), true);
  assert.equal(permissionAllowed("clipboard-sanitized-write", ORIGIN, ORIGIN), true);
  assert.equal(permissionAllowed("fullscreen", `${ORIGIN}/`, ORIGIN), true);
  assert.equal(permissionAllowed("media", `${ORIGIN}/`, ORIGIN), false);
  assert.equal(permissionAllowed("clipboard-read", `${ORIGIN}/`, ORIGIN), false);
  assert.equal(permissionAllowed("notifications", "https://www.youtube.com/embed/x", ORIGIN), false);
  assert.equal(permissionAllowed("notifications", "https://app.jdconnect.in.evil.com/", ORIGIN), false);
  assert.equal(permissionAllowed("notifications", "file:///C:/x.html", ORIGIN), false);
  assert.equal(permissionAllowed("notifications", "", ORIGIN), false);
  assert.equal(permissionAllowed("notifications", undefined, ORIGIN), false);
});

test("navigation: Connect + Microsoft stay, Google gets the notice, the rest opens in the browser", () => {
  assert.equal(navigationFor(`${ORIGIN}/chat`, ORIGIN), "stay");
  assert.equal(navigationFor("https://login.microsoftonline.com/common/oauth2/v2.0/authorize?x=1", ORIGIN), "stay");
  assert.equal(navigationFor("https://login.live.com/oauth20_authorize.srf", ORIGIN), "stay");
  assert.equal(navigationFor("https://accounts.google.com/o/oauth2/v2/auth?client_id=x", ORIGIN), "google");
  assert.equal(navigationFor("http://login.microsoftonline.com/", ORIGIN), "external");
  assert.equal(navigationFor("https://example.com/", ORIGIN), "external");
  assert.equal(navigationFor("https://app.jdconnect.in.evil.com/", ORIGIN), "external");
  assert.equal(navigationFor("javascript:alert(1)", ORIGIN), "external");
  assert.equal(navigationFor("not a url", ORIGIN), "external");
});

test("offline screen waits longer after each failed try, up to 2 minutes", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 50].map(offlineWait), [8, 16, 32, 64, 120, 120, 120]);
  assert.equal(offlineWait(-1), 8);
  assert.equal(offlineWait(NaN), 8);
});

test("spelling: the office's languages first (only those available), then the rest", () => {
  const preferred = [
    { code: "en-US", label: "English (US)" },
    { code: "en-IN", label: "English (India)" },
    { code: "hi", label: "Hindi" },
  ];
  const r = spellChoices(["fr", "en-US", "de", "en-GB"], preferred, (c) => `name:${c}`);
  assert.deepEqual(r.main, [{ code: "en-US", label: "English (US)" }]);
  assert.deepEqual(r.more, [
    { code: "de", label: "name:de" },
    { code: "en-GB", label: "name:en-GB" },
    { code: "fr", label: "name:fr" },
  ]);
  assert.deepEqual(spellChoices([], preferred), { main: [], more: [] });
});

test("window: remembers the normal size and whether it was maximised", () => {
  const n = { x: 10, y: 20, width: 1280, height: 820 };
  assert.deepEqual(windowStateToSave(n, true), { ...n, maximized: true });
  assert.deepEqual(windowStateToSave(n, false), n);
});
