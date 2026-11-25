/**
 * Office network lock: from JD's office addresses only JD's people, only JD, no new or other organisations;
 * owners exempt; other networks untouched.
 *   node --import tsx --test test/office-lock.test.ts   (DATABASE_URL = a migrated, disposable database)
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { closeDb, getDb, schema } from "../src/index";
import { invalidateOfficeLocks, officeAllowsNewOrg, officeAllowsOrg, officeAllowsSignIn, officeLockFor } from "../src/access/office-lock";

const db = getDb();
const run = Date.now().toString(36);
const JD = `ol_jd_${run}`, OTHER = `ol_other_${run}`;
const owner = `ol_owner_${run}`, staff = `ol_staff_${run}`, outsider = `ol_out_${run}`;
const OFFICE = "203.0.113.45", HOME = "198.51.100.7";

before(async () => {
  await db.insert(schema.organizations).values([{ id: JD, name: "JD", slug: `ol-jd-${run}` }, { id: OTHER, name: "Other", slug: `ol-ot-${run}` }]);
  await db.insert(schema.users).values([owner, staff, outsider].map((id) => ({ id, name: id, email: `${id}@t.test` })));
  await db.insert(schema.members).values([
    { id: `${owner}m`, organizationId: JD, userId: owner, role: "owner" },
    { id: `${staff}m`, organizationId: JD, userId: staff, role: "member" },
    { id: `${staff}m2`, organizationId: OTHER, userId: staff, role: "owner" }, // staff's own side organisation
    { id: `${outsider}m`, organizationId: OTHER, userId: outsider, role: "member" },
  ]);
  await db.insert(schema.organizationDomains).values({ domain: `jd-${run}.test`, organizationId: JD });
  await db.insert(schema.ipRules).values({ organizationId: JD, kind: "allow", cidr: "203.0.113.0/24", label: "Office" });
  await db.insert(schema.orgSettings).values({ organizationId: JD, officeLock: true });
  invalidateOfficeLocks();
});
after(() => closeDb());

test("off the office network nothing changes", async () => {
  const l = await officeLockFor(db, HOME, { userId: outsider });
  assert.equal(l.locked, false);
  assert.ok(officeAllowsSignIn(l) && officeAllowsOrg(l, OTHER) && officeAllowsNewOrg(l));
});

test("on the office network: staff only JD, no new or other organisations", async () => {
  const l = await officeLockFor(db, OFFICE, { userId: staff, email: `${staff}@t.test` });
  assert.equal(l.locked, true);
  assert.ok(officeAllowsSignIn(l));
  assert.ok(officeAllowsOrg(l, JD));
  assert.equal(officeAllowsOrg(l, OTHER), false); // their own side organisation is closed here
  assert.equal(officeAllowsNewOrg(l), false);
  assert.equal(officeAllowsNewOrg(l, OTHER), false);
  assert.equal(officeAllowsNewOrg(l, JD), true); // joining JD itself is fine
});

test("outside accounts can't sign in at the office; company-domain newcomers can; owners are exempt", async () => {
  assert.equal(officeAllowsSignIn(await officeLockFor(db, OFFICE, { email: `${outsider}@t.test` })), false);
  assert.equal(officeAllowsSignIn(await officeLockFor(db, OFFICE, { email: "someone@gmail.com" })), false);
  assert.equal(officeAllowsSignIn(await officeLockFor(db, OFFICE, { email: `new.hire@jd-${run}.test` })), true);
  const o = await officeLockFor(db, OFFICE, { userId: owner });
  assert.ok(o.locked && o.exempt && officeAllowsOrg(o, OTHER) && officeAllowsNewOrg(o));
});

test("switching the lock off opens the network again", async () => {
  await db.update(schema.orgSettings).set({ officeLock: false }).where(eq(schema.orgSettings.organizationId, JD));
  invalidateOfficeLocks();
  assert.equal((await officeLockFor(db, OFFICE, { userId: staff })).locked, false);
});
