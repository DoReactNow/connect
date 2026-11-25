/**
 * Lead access (2026-11-26): who sees which leads — defaults per role, team / location / custom rules, websites,
 * unassigned leads, hidden contact details, export, and that a reassigned lead disappears for the first agent.
 *   node --import tsx --test test/lead-access.test.ts   (DATABASE_URL = a migrated, disposable database)
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import { closeDb, getDb, schema, withOrg } from "../src/index";
import { canSeeLead, filterCanSee, leadScopeOf, leadScopeWhere, maskLead, saveLeadAccessRule, deleteLeadAccessRule } from "../src/leads/access";

const db = getDb();
const run = Date.now().toString(36);
const A = `la_${run}`;
const SRC1 = `la_jg_${run}`, SRC2 = `la_tf_${run}`;
const [owner, admin, mgrN, mgrR, agN1, agN2, agR, other] = ["owner", "admin", "mgrN", "mgrR", "agN1", "agN2", "agR", "other"].map((x) => `la_${x}_${run}`) as [string, string, string, string, string, string, string, string];
let noida = "", remote = "", teamN = "", teamR = "";
const leadIds: Record<string, string> = {};

/** Leads this person sees, by externalId. */
async function sees(userId: string) {
  return withOrg(A, async (tx) => {
    const s = await leadScopeOf(tx, A, userId);
    const rows = await tx.select({ e: schema.leads.externalId }).from(schema.leads).where(and(eq(schema.leads.organizationId, A), leadScopeWhere(s)));
    return rows.map((r) => r.e).sort();
  });
}

before(async () => {
  await db.insert(schema.organizations).values({ id: A, name: "A", slug: `la-${run}` });
  const people = [owner, admin, mgrN, mgrR, agN1, agN2, agR, other];
  await db.insert(schema.users).values(people.map((id) => ({ id, name: id, email: `${id}@t.test` })));
  await db.insert(schema.members).values([
    { id: `${owner}m`, organizationId: A, userId: owner, role: "owner" },
    { id: `${admin}m`, organizationId: A, userId: admin, role: "admin" },
    { id: `${mgrN}m`, organizationId: A, userId: mgrN, role: "manager" },
    { id: `${mgrR}m`, organizationId: A, userId: mgrR, role: "manager" },
    { id: `${agN1}m`, organizationId: A, userId: agN1, role: "member" },
    { id: `${agN2}m`, organizationId: A, userId: agN2, role: "member" },
    { id: `${agR}m`, organizationId: A, userId: agR, role: "member" },
    { id: `${other}m`, organizationId: A, userId: other, role: "member" },
  ]);
  [noida, remote] = (await db.insert(schema.locations).values([{ organizationId: A, name: "Noida" }, { organizationId: A, name: "Remote" }]).returning()).map((l) => l.id) as [string, string];
  [teamN, teamR] = (await db.insert(schema.teams).values([{ organizationId: A, name: "Night Noida", locationId: noida }, { organizationId: A, name: "Night Remote", locationId: remote }]).returning()).map((t) => t.id) as [string, string];
  await db.insert(schema.teamMembers).values([
    { organizationId: A, teamId: teamN, userId: mgrN, role: "manager" },
    { organizationId: A, teamId: teamN, userId: agN1 },
    { organizationId: A, teamId: teamN, userId: agN2 },
    { organizationId: A, teamId: teamR, userId: mgrR, role: "manager" },
    { organizationId: A, teamId: teamR, userId: agR },
  ]);
  await db.insert(schema.memberProfiles).values({ organizationId: A, userId: other, locationId: noida }); // works at Noida, no team
  await db.insert(schema.leadSources).values([
    { id: SRC1, organizationId: A, name: "Junkyard Gold", short: "JG", domain: `jg-${run}.test`, secret: "s" },
    { id: SRC2, organizationId: A, name: "Tagore Fusion", short: "TF", domain: `tf-${run}.test`, secret: "s" },
  ]);
  const rows = await db
    .insert(schema.leads)
    .values([
      { organizationId: A, sourceId: SRC1, externalId: "n1", number: 1, assignedTo: agN1, phone: "+16145550187", email: "sarah@example.com" },
      { organizationId: A, sourceId: SRC2, externalId: "n2", number: 2, assignedTo: agN2 },
      { organizationId: A, sourceId: SRC1, externalId: "r1", number: 3, assignedTo: agR },
      { organizationId: A, sourceId: SRC1, externalId: "o1", number: 4, assignedTo: other },
      { organizationId: A, sourceId: SRC2, externalId: "u1", number: 5, assignedTo: null },
    ])
    .returning();
  for (const r of rows) leadIds[r.externalId] = r.id;
});
after(() => closeDb());

test("defaults: owner and admin all, manager their team (+ unassigned), agent only own", async () => {
  assert.deepEqual(await sees(owner), ["n1", "n2", "o1", "r1", "u1"]);
  assert.deepEqual(await sees(admin), ["n1", "n2", "o1", "r1", "u1"]);
  assert.deepEqual(await sees(mgrN), ["n1", "n2", "u1"]);
  assert.deepEqual(await sees(mgrR), ["r1", "u1"]);
  assert.deepEqual(await sees(agN1), ["n1"]);
  const s = await leadScopeOf(db, A, agN1);
  assert.equal(s.canExport, false);
  assert.equal((await leadScopeOf(db, A, admin)).canExport, true);
});

test("location rule: everyone at their office (profile or team based there)", async () => {
  await saveLeadAccessRule(db, A, owner, { subjectKind: "user", subjectId: agN2, level: "location" });
  assert.deepEqual(await sees(agN2), ["n1", "n2", "o1"]); // Noida via team, "other" via profile; no unassigned by default
  await saveLeadAccessRule(db, A, owner, { subjectKind: "user", subjectId: agN2, level: "location", locationIds: [remote] });
  assert.deepEqual(await sees(agN2), ["n2", "r1"]); // picked office + always own
  await deleteLeadAccessRule(db, A, "user", agN2);
  assert.deepEqual(await sees(agN2), ["n2"]);
});

test("role rule applies to the whole role; a person's own rule beats it", async () => {
  await saveLeadAccessRule(db, A, owner, { subjectKind: "role", subjectId: "manager", level: "all", sourceIds: [SRC1] });
  assert.deepEqual(await sees(mgrR), ["n1", "o1", "r1"]); // Junkyard Gold only (the unassigned lead is Tagore Fusion)
  await saveLeadAccessRule(db, A, owner, { subjectKind: "user", subjectId: mgrR, level: "own" });
  assert.deepEqual(await sees(mgrR), []); // own rule: none assigned to mgrR
  await deleteLeadAccessRule(db, A, "user", mgrR);
  await deleteLeadAccessRule(db, A, "role", "manager");
  assert.deepEqual(await sees(mgrR), ["r1", "u1"]);
});

test("custom: chosen people only, no unassigned unless switched on; owner can't be limited", async () => {
  await saveLeadAccessRule(db, A, owner, { subjectKind: "user", subjectId: agR, level: "custom", userIds: [agN1] });
  assert.deepEqual(await sees(agR), ["n1", "r1"]);
  await saveLeadAccessRule(db, A, owner, { subjectKind: "user", subjectId: agR, level: "custom", userIds: [agN1], seeUnassigned: true });
  assert.deepEqual(await sees(agR), ["n1", "r1", "u1"]);
  await saveLeadAccessRule(db, A, owner, { subjectKind: "role", subjectId: "admin", level: "none" });
  assert.deepEqual(await sees(admin), []);
  await saveLeadAccessRule(db, A, admin, { subjectKind: "user", subjectId: owner, level: "none" });
  assert.equal((await sees(owner)).length, 5);
  await deleteLeadAccessRule(db, A, "role", "admin");
  await deleteLeadAccessRule(db, A, "user", agR);
});

test("reassigned away → the first agent stops seeing it at once", async () => {
  const lead = (await db.query.leads.findFirst({ where: eq(schema.leads.id, leadIds.n1!) }))!;
  const s1 = await leadScopeOf(db, A, agN1);
  assert.equal(canSeeLead(s1, lead), true);
  await db.update(schema.leads).set({ assignedTo: agR }).where(eq(schema.leads.id, lead.id));
  assert.deepEqual(await sees(agN1), []);
  assert.equal(canSeeLead(s1, { ...lead, assignedTo: agR }), false);
  await db.update(schema.leads).set({ assignedTo: agN1 }).where(eq(schema.leads.id, lead.id));
});

test("hidden contact details and alert recipients", async () => {
  await saveLeadAccessRule(db, A, owner, { subjectKind: "user", subjectId: mgrN, level: "team", maskContact: true });
  const s = await leadScopeOf(db, A, mgrN);
  const lead = (await db.query.leads.findFirst({ where: eq(schema.leads.id, leadIds.n1!) }))!;
  const m = maskLead(s, lead);
  assert.equal(m.masked, true);
  assert.equal(m.phone, "+16145 ••• ••87");
  assert.equal(m.email, "s•••@example.com");
  assert.equal(maskLead(await leadScopeOf(db, A, agN1), lead).phone, "+16145550187"); // their own lead: full number
  // Alerts only reach people who can see the lead
  assert.deepEqual((await filterCanSee(db, A, [owner, admin, mgrR, agN2], lead)).sort(), [admin, owner].sort());
  await deleteLeadAccessRule(db, A, "user", mgrN);
});
