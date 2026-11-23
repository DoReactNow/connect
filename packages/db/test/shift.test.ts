import { test } from "node:test";
import assert from "node:assert/strict";
import { currentOrLastShift, isOnShift, stateFromZip, timezoneForState, scrubCardData, normalizePhone } from "../src/leads/index";

const S = { timezone: "Asia/Kolkata", shiftStart: "20:00", shiftEnd: "06:00", shiftDays: [1, 2, 3, 4, 5, 6] };
const ist = (iso: string) => new Date(iso + "+05:30");

test("overnight shift belongs to the day it starts", () => {
  assert.equal(isOnShift(S, ist("2026-11-23T21:00:00")), true); // Mon 9 PM
  assert.equal(isOnShift(S, ist("2026-11-24T05:59:00")), true); // Tue 5:59 AM (Monday's shift)
  assert.equal(isOnShift(S, ist("2026-11-24T06:00:00")), false); // Tue 6 AM
  assert.equal(isOnShift(S, ist("2026-11-24T19:59:00")), false); // Tue 7:59 PM
  assert.equal(isOnShift(S, ist("2026-11-29T21:00:00")), false); // Sun 9 PM — no shift
  assert.equal(isOnShift(S, ist("2026-11-30T02:00:00")), false); // Mon 2 AM = Sunday's shift → off
  assert.equal(isOnShift(S, ist("2026-11-29T02:00:00")), true); // Sun 2 AM = Saturday's shift
});

test("current or last shift window", () => {
  const w = currentOrLastShift(S, ist("2026-11-24T02:00:00"));
  assert.equal(w.start.toISOString(), ist("2026-11-23T20:00:00").toISOString());
  assert.equal(w.end.toISOString(), ist("2026-11-24T06:00:00").toISOString());
  const w2 = currentOrLastShift(S, ist("2026-11-24T12:00:00")); // daytime → last night's
  assert.equal(w2.start.toISOString(), ist("2026-11-23T20:00:00").toISOString());
  const w3 = currentOrLastShift(S, ist("2026-11-30T10:00:00")); // Monday morning → Saturday's shift
  assert.equal(w3.start.toISOString(), ist("2026-11-28T20:00:00").toISOString());
});

test("zip → state → time zone", () => {
  assert.equal(stateFromZip("43215"), "OH");
  assert.equal(stateFromZip("90210"), "CA");
  assert.equal(stateFromZip("77001"), "TX");
  assert.equal(stateFromZip("85001"), "AZ");
  assert.equal(stateFromZip("abc"), null);
  assert.equal(timezoneForState("OH"), "America/New_York");
  assert.equal(timezoneForState("AZ"), "America/Phoenix");
});

test("card data is scrubbed, phones normalised", () => {
  const t = scrubCardData("Need it fast\nCard: 4111 1111 1111 1111\nCVV: 123\nThanks");
  assert.ok(t && !t.includes("4111") && !/cvv/i.test(t) && t.includes("Need it fast"));
  assert.equal(scrubCardData("Call 6145550123 please"), "Call 6145550123 please");
  assert.equal(normalizePhone("(614) 555-0123"), "+16145550123");
  assert.equal(normalizePhone("1-614-555-0123"), "+16145550123");
  assert.equal(normalizePhone("12"), null);
});
