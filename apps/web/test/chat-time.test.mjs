import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { calendarDaysBetween, chatDayLabel, dayKey, sameDay } from "../src/components/chat/chat-time.ts";

describe("chat-time (dates in the person's own time zone)", () => {
  it("puts a night-shift message on the IST day, not the UTC day", () => {
    // 20:00 UTC on 9 Dec = 01:30 IST on 10 Dec
    assert.equal(dayKey("2026-12-09T20:00:00Z", "Asia/Kolkata"), "2026-12-10");
    assert.equal(dayKey("2026-12-09T20:00:00Z", "UTC"), "2026-12-09");
    assert.equal(sameDay("2026-12-09T20:00:00Z", "2026-12-10T10:00:00Z", "Asia/Kolkata"), true);
    assert.equal(sameDay("2026-12-09T20:00:00Z", "2026-12-10T10:00:00Z", "UTC"), false);
  });

  it("counts calendar days, not 24-hour periods", () => {
    // 23:00 IST → 01:00 IST next day is 2 hours but 1 calendar day
    assert.equal(calendarDaysBetween("2026-12-09T17:30:00Z", "2026-12-09T19:30:00Z", "Asia/Kolkata"), 1);
    assert.equal(calendarDaysBetween("2026-12-01T06:00:00Z", "2026-12-15T05:00:00Z", "Asia/Kolkata"), 14);
    assert.equal(calendarDaysBetween("2026-12-15T05:00:00Z", "2026-12-01T06:00:00Z", "Asia/Kolkata"), -14);
  });

  it("labels Today / Yesterday / a date", () => {
    const now = Date.parse("2026-12-10T06:00:00Z"); // 11:30 IST on 10 Dec
    const o = { tz: "Asia/Kolkata", locale: "en-IN", today: "Today", yesterday: "Yesterday", now };
    assert.equal(chatDayLabel("2026-12-09T20:00:00Z", o), "Today");
    assert.equal(chatDayLabel("2026-12-09T10:00:00Z", o), "Yesterday");
    assert.match(chatDayLabel("2026-12-07T10:00:00Z", o), /7 December/);
  });
});
