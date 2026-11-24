/** CSV users import + roles matrix — pure functions, no database. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { emailTypoHint, parseCsv, parseUsersCsv } from "../src/people/csv";
import { can, PERMISSIONS, ROLES } from "../src/roles";

test("parseCsv: quotes, escaped quotes, CRLF, BOM, blank lines, semicolons", () => {
  const rows = parseCsv('﻿name,email\r\n"Sharma, Priya",priya@x.in\r\n\r\n"Say ""hi""";b@x.in\nc;d@x.in');
  assert.deepEqual(rows, [["name", "email"], ["Sharma, Priya", "priya@x.in"], ['Say "hi"', "b@x.in"], ["c", "d@x.in"]]);
});

test("parseUsersCsv: header aliases, roles, teams, errors and warnings", () => {
  const csv = [
    "Full name,Email,Role,Department",
    "Priya,PRIYA@jd.in,admin,Sales",
    "Ravi,ravi@jd.in,,Night",
    "Bad,not-an-email,member,",
    "Dup,priya@jd.in,member,",
    "Typo,karan@gmial.com,member,",
    "Boss,boss@jd.in,owner,",
    "Weird,w@jd.in,superuser,",
    "Old,old@jd.in,member,",
    "Again,again@jd.in,guest,",
  ].join("\n");
  const { rows, error } = parseUsersCsv(csv, { teams: [{ id: "t1", name: "sales" }], members: ["old@jd.in"], pending: ["again@jd.in"] });
  assert.equal(error, null);
  assert.equal(rows.length, 9);
  const [priya, ravi, bad, dup, typo, boss, weird, old, again] = rows;
  assert.deepEqual([priya!.email, priya!.role, priya!.teamId, priya!.errors], ["priya@jd.in", "admin", "t1", []]);
  assert.equal(priya!.line, 2);
  assert.equal(ravi!.role, "member"); // empty role → member
  assert.match(ravi!.warnings[0]!, /No team called/);
  assert.match(bad!.errors[0]!, /doesn’t look right/);
  assert.match(dup!.errors[0]!, /Same email as line 2/);
  assert.match(typo!.warnings[0]!, /gmail\.com/);
  assert.equal(typo!.errors.length, 0);
  assert.match(boss!.errors[0]!, /Only an owner/);
  assert.match(weird!.errors[0]!, /Unknown role/);
  assert.match(old!.errors[0]!, /Already in the organisation/);
  assert.match(again!.warnings[0]!, /Already invited/);
  // owners may invite owners
  assert.equal(parseUsersCsv("email,role\nb@jd.in,owner", { teams: [], members: [], pending: [], allowOwner: true }).rows[0]!.errors.length, 0);
});

test("parseUsersCsv: no header → name,email,role,team; missing email column; too many rows", () => {
  const r = parseUsersCsv("Neha,neha@jd.in,guest", { teams: [], members: [], pending: [] });
  assert.deepEqual([r.rows[0]!.name, r.rows[0]!.email, r.rows[0]!.role], ["Neha", "neha@jd.in", "guest"]);
  assert.match(parseUsersCsv("name,phone\nA,123", { teams: [], members: [], pending: [] }).error!, /email/);
  assert.match(parseUsersCsv("", { teams: [], members: [], pending: [] }).error!, /empty/);
  const many = "email\n" + Array.from({ length: 6 }, (_, i) => `p${i}@x.in`).join("\n");
  assert.match(parseUsersCsv(many, { teams: [], members: [], pending: [], maxRows: 5 }).error!, /Up to 5/);
});

test("emailTypoHint", () => {
  assert.equal(emailTypoHint("a@gmial.com"), "gmail.com");
  assert.equal(emailTypoHint("a@jdfusion.in"), null);
});

test("roles matrix: owners/admins manage people, others can't", () => {
  for (const r of ROLES) assert.equal(can(r, "members.manage"), r === "owner" || r === "admin", r);
  assert.equal(can("guest", "chat.send"), true);
  assert.equal(can("guest", "tasks.use"), false);
  assert.equal(can("nobody", "chat.send"), false);
  assert.ok(PERMISSIONS.every((p) => p.roles.includes("owner"))); // owner can do everything
});
