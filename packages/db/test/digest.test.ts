// Daily digest timing + wording (no database). Run: pnpm --filter @connect/db test
import { test } from "node:test";
import assert from "node:assert/strict";
import { digestDue, digestText, localParts } from "../src/home/digest";

test("digest goes on weekdays during 9:00–9:59 in the person's own time zone, once a day", () => {
  // Tue 24 Nov 2026 03:45 UTC = 09:15 IST
  const tue915ist = new Date("2026-11-24T03:45:00Z");
  assert.equal(digestDue("Asia/Kolkata", tue915ist, null), true);
  assert.equal(digestDue("Asia/Kolkata", tue915ist, "2026-11-24"), false); // already sent today
  assert.equal(digestDue("Asia/Kolkata", tue915ist, "2026-11-23"), true);
  assert.equal(digestDue("America/New_York", tue915ist, null), false); // 22:45 Monday in New York
  assert.equal(digestDue("America/New_York", new Date("2026-11-24T14:10:00Z"), null), true); // 09:10 EST
  // Sat 28 Nov 09:15 IST
  assert.equal(digestDue("Asia/Kolkata", new Date("2026-11-28T03:45:00Z"), null), false);
  assert.equal(localParts("Asia/Kolkata", tue915ist).date, "2026-11-24");
});

test("digest text lists what needs you, tasks due and channels, with a link and how to turn it off", () => {
  const d = digestText("Priya Sharma", "https://app.jdconnect.in", [{ title: "Ravi mentioned you in #sales" }], [{ key: "JD-12", title: "Send quote" }, { key: "JD-13", title: "Call back" }], [{ name: "general", unread: 4 }]);
  assert.equal(d.body, "1 thing needs you · 2 tasks due today · 1 channel to catch up on");
  assert.match(d.text, /^Good morning, Priya\./);
  assert.match(d.text, /• JD-12 Send quote/);
  assert.match(d.text, /• #general · 4 new/);
  assert.match(d.text, /https:\/\/app\.jdconnect\.in\//);
  assert.match(d.text, /Daily digest/);
  assert.equal(d.empty, false);
  assert.equal(digestText("", "x", [], [], []).empty, true);
});
