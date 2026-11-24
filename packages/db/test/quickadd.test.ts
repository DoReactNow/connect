import { test } from "node:test";
import assert from "node:assert/strict";
import { parseQuickAdd } from "../src/tasks/quickadd";

const people = [{ id: "neha", name: "Neha Gupta" }, { id: "ravi", name: "Ravi Kumar" }, { id: "ravina", name: "Ravina Shah" }];
const projects = [{ id: "bill", name: "Billing" }, { id: "fu", name: "Lead follow-ups" }];
const now = new Date("2026-11-24T10:00:00+05:30"); // Tuesday 10 AM IST
const ist = { people, projects, timezone: "Asia/Kolkata", now };

test("people, project, priority, labels, weekday + time", () => {
  const r = parseQuickAdd("Send GST invoice to Acme @Neha #Billing !high +finance Fri 5pm", ist);
  assert.equal(r.title, "Send GST invoice to Acme");
  assert.deepEqual(r.assigneeIds, ["neha"]);
  assert.equal(r.projectId, "bill");
  assert.equal(r.priority, "high");
  assert.deepEqual(r.labels, ["finance"]);
  assert.equal(r.due!.at.toISOString(), new Date("2026-11-27T17:00:00+05:30").toISOString());
  assert.equal(r.due!.allDay, false);
});

test("full names, tomorrow, all-day", () => {
  const r = parseQuickAdd("Call back @Ravi Kumar tomorrow", ist);
  assert.deepEqual(r.assigneeIds, ["ravi"]);
  assert.equal(r.title, "Call back");
  assert.equal(r.due!.allDay, true);
  assert.equal(r.due!.at.toISOString(), new Date("2026-11-25T23:59:00+05:30").toISOString());
});

test("US shift: same words in US Eastern", () => {
  const r = parseQuickAdd("Quote follow-up tomorrow 10am", { ...ist, timezone: "America/New_York" });
  // 10 AM IST on 24 Nov = 23:30 on 23 Nov in New York → "tomorrow" there is 24 Nov
  assert.equal(r.due!.at.toISOString(), new Date("2026-11-24T10:00:00-05:00").toISOString());
});

test("dates: 27 nov, 3/12 (dd/mm), in 3 days, time only, unknown tokens kept", () => {
  assert.equal(parseQuickAdd("Pay rent 27 nov", ist).due!.at.toISOString(), new Date("2026-11-27T23:59:00+05:30").toISOString());
  assert.equal(parseQuickAdd("Pay rent 3/12", ist).due!.at.toISOString(), new Date("2026-12-03T23:59:00+05:30").toISOString());
  assert.equal(parseQuickAdd("Check in 3 days", ist).due!.at.toISOString(), new Date("2026-11-27T23:59:00+05:30").toISOString());
  assert.equal(parseQuickAdd("Standup 9am", ist).due!.at.toISOString(), new Date("2026-11-25T09:00:00+05:30").toISOString()); // 9 AM passed → tomorrow
  const r = parseQuickAdd("Email @Unknown about #Nothing", ist);
  assert.equal(r.title, "Email @Unknown about #Nothing");
  assert.equal(r.due, null);
});
