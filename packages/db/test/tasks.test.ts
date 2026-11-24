/** Task integration tests — need DATABASE_URL pointing at a migrated, disposable database. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import { closeDb, getDb, schema, withOrg } from "../src/index";
import {
  addComment, createTask, findTask, getTaskForUpdate, listTasks, newTaskEffects, processTaskReminders, setBlockedBy, setStatus,
  syncLeadFollowUpTask, viewerFor, type Actor,
} from "../src/tasks/index";

const db = getDb();
const run = Date.now().toString(36);
const A = `torg_a_${run}`, B = `torg_b_${run}`;
const boss = `tu_boss_${run}`, mgr = `tu_mgr_${run}`, ravi = `tu_ravi_${run}`, neha = `tu_neha_${run}`, other = `tu_other_${run}`;
const act = (id: string, label = id): Actor => ({ id, label });
let teamId = "";

before(async () => {
  await db.insert(schema.organizations).values([{ id: A, name: "A", slug: `ta-${run}` }, { id: B, name: "B", slug: `tb-${run}` }]);
  await db.insert(schema.users).values([
    { id: boss, name: "Boss", email: `boss-${run}@t.test` }, { id: mgr, name: "Mona Manager", email: `mgr-${run}@t.test` },
    { id: ravi, name: "Ravi", email: `ravi-${run}@t.test` }, { id: neha, name: "Neha", email: `neha-${run}@t.test` }, { id: other, name: "Other", email: `o-${run}@t.test` },
  ]);
  await db.insert(schema.members).values([
    { id: `tm1${run}`, organizationId: A, userId: boss, role: "owner" }, { id: `tm2${run}`, organizationId: A, userId: mgr, role: "manager" },
    { id: `tm3${run}`, organizationId: A, userId: ravi, role: "member" }, { id: `tm4${run}`, organizationId: A, userId: neha, role: "member" },
    { id: `tm5${run}`, organizationId: B, userId: other, role: "owner" },
  ]);
  await db.insert(schema.orgSettings).values({ organizationId: A, taskPrefix: "JD" });
  await db.insert(schema.userPrefs).values([{ userId: ravi, timezone: "America/New_York" }, { userId: neha, timezone: "Asia/Kolkata" }]);
});
after(() => closeDb());

const V = (uid: string, role: string) => withOrg(A, (tx) => viewerFor(tx, A, uid, role));

test("create, numbering, assignment notification, visibility", async () => {
  const fx = newTaskEffects();
  const t1 = await withOrg(A, (tx) => createTask(tx, fx, A, act(boss), { title: "Send GST invoice", assigneeIds: [ravi], checklist: ["Draft", "Send"] }));
  assert.equal(t1.number, 1);
  assert.equal(fx.notifications.length, 1); // Ravi
  const t2 = await withOrg(A, (tx) => createTask(tx, newTaskEffects(), A, act(boss), { title: "Private boss note" }));
  assert.equal(t2.number, 2);
  const rv = await V(ravi, "member");
  const nv = await V(neha, "member");
  const mine = await withOrg(A, (tx) => listTasks(tx, A, rv, { scope: "my" }));
  assert.deepEqual(mine.map((t) => t.key), ["JD-1"]);
  assert.equal(mine[0]!.checklistTotal, 2);
  assert.equal(await withOrg(A, (tx) => findTask(tx, A, nv, "JD-1")), null); // Neha isn't involved
  const mv = await V(mgr, "manager");
  assert.ok(await withOrg(A, (tx) => findTask(tx, A, mv, "JD-2"))); // manager, no teams → sees all
  assert.equal((await withOrg(B, (tx) => tx.select().from(schema.tasks))).filter((t) => t.organizationId === A).length, 0); // tenant guard
});

test("projects: org-visible, private, team; managers see their teams", async () => {
  const [pub] = await withOrg(A, (tx) => tx.insert(schema.projects).values({ organizationId: A, name: `Ops ${run}`, visibility: "org" }).returning());
  const [priv] = await withOrg(A, (tx) => tx.insert(schema.projects).values({ organizationId: A, name: `Secret ${run}`, visibility: "private" }).returning());
  const [team] = await withOrg(A, (tx) => tx.insert(schema.teams).values({ organizationId: A, name: `Night ${run}` }).returning());
  teamId = team!.id;
  await withOrg(A, (tx) => tx.insert(schema.teamMembers).values([{ organizationId: A, teamId, userId: mgr, role: "manager" }, { organizationId: A, teamId, userId: neha, role: "member" }]));
  const [teamProj] = await withOrg(A, (tx) => tx.insert(schema.projects).values({ organizationId: A, name: `Night tasks ${run}`, visibility: "team", teamId }).returning());
  await withOrg(A, (tx) => createTask(tx, newTaskEffects(), A, act(boss), { title: "Public ops", projectId: pub!.id }));
  await withOrg(A, (tx) => createTask(tx, newTaskEffects(), A, act(boss), { title: "Secret plan", projectId: priv!.id }));
  await withOrg(A, (tx) => createTask(tx, newTaskEffects(), A, act(boss), { title: "Night shift checklist", projectId: teamProj!.id }));
  const titles = async (uid: string, role: string) => (await withOrg(A, async (tx) => listTasks(tx, A, await viewerFor(tx, A, uid, role), {}))).map((t) => t.title);
  const ravis = await titles(ravi, "member");
  assert.ok(ravis.includes("Public ops") && !ravis.includes("Secret plan") && !ravis.includes("Night shift checklist"));
  const nehas = await titles(neha, "member");
  assert.ok(nehas.includes("Night shift checklist"));
  // the org now has teams → the manager sees their team's work + org projects, not the private one or Ravi's JD-1
  const mgrs = await titles(mgr, "manager");
  assert.ok(mgrs.includes("Night shift checklist") && mgrs.includes("Public ops") && !mgrs.includes("Secret plan") && !mgrs.includes("Send GST invoice"));
  assert.ok((await titles(boss, "owner")).includes("Secret plan"));
});

test("review flow: done → in review → sent back → approved; repeat creates the next", async () => {
  const fx = newTaskEffects();
  const t = await withOrg(A, (tx) => createTask(tx, fx, A, act(boss), { title: "Weekly report", assigneeIds: [neha], reviewerId: boss, dueAt: new Date("2026-11-27T12:30:00Z"), recurrence: { freq: "weekly" } }));
  const s1 = await withOrg(A, async (tx) => setStatus(tx, newTaskEffects(), (await getTaskForUpdate(tx, t.id))!, "done", act(neha)));
  assert.equal(s1.status, "in_review");
  const fx2 = newTaskEffects();
  const s2 = await withOrg(A, async (tx) => setStatus(tx, fx2, (await getTaskForUpdate(tx, t.id))!, "in_progress", act(boss), { reason: "Add the totals" }));
  assert.equal(s2.status, "in_progress");
  assert.equal(fx2.notifications.length, 1); // Neha told it was sent back
  await withOrg(A, async (tx) => setStatus(tx, newTaskEffects(), (await getTaskForUpdate(tx, t.id))!, "done", act(neha)));
  const s4 = await withOrg(A, async (tx) => setStatus(tx, newTaskEffects(), (await getTaskForUpdate(tx, t.id))!, "done", act(boss)));
  assert.equal(s4.status, "done");
  const next = await db.query.tasks.findFirst({ where: and(eq(schema.tasks.organizationId, A), eq(schema.tasks.recurrenceFromId, t.id)) });
  assert.ok(next);
  assert.equal(next!.dueAt!.toISOString(), "2026-12-04T12:30:00.000Z");
  assert.equal(next!.status, "todo");
});

test("blocked by, comments with mentions", async () => {
  const a = await withOrg(A, (tx) => createTask(tx, newTaskEffects(), A, act(boss), { title: "Get quote", assigneeIds: [ravi] }));
  const b = await withOrg(A, (tx) => createTask(tx, newTaskEffects(), A, act(boss), { title: "Send invoice", assigneeIds: [neha] }));
  await withOrg(A, async (tx) => setBlockedBy(tx, newTaskEffects(), (await getTaskForUpdate(tx, b.id))!, act(boss), a.id, true));
  await assert.rejects(withOrg(A, async (tx) => setBlockedBy(tx, newTaskEffects(), (await getTaskForUpdate(tx, a.id))!, act(boss), b.id, true)));
  const row = (await withOrg(A, async (tx) => listTasks(tx, A, await viewerFor(tx, A, boss, "owner"), { ids: [b.id] })))[0]!;
  assert.equal(row.blockedBy, 1);
  const fx = newTaskEffects();
  await withOrg(A, async (tx) => setStatus(tx, fx, (await getTaskForUpdate(tx, a.id))!, "done", act(ravi)));
  assert.ok(fx.notifications.length >= 2); // creator told it's done + Neha told she's unblocked
  const fx2 = newTaskEffects();
  await withOrg(A, async (tx) => addComment(tx, fx2, (await getTaskForUpdate(tx, b.id))!, act(boss), `Please check <@${mgr}>`));
  assert.ok(fx2.notifications.length >= 2); // Mona (mention) + Neha (assignee)
});

test("reminders: due soon + overdue at 10 AM in each person's time zone", async () => {
  const now = new Date("2026-11-26T05:00:00Z"); // 10:30 IST, 00:00 New York
  const soon = await withOrg(A, (tx) => createTask(tx, newTaskEffects(), A, act(boss), { title: "Call at 11 IST", assigneeIds: [neha], dueAt: new Date("2026-11-26T05:30:00Z") }));
  const late = await withOrg(A, (tx) => createTask(tx, newTaskEffects(), A, act(boss), { title: "Was due yesterday", assigneeIds: [neha, ravi], dueAt: new Date("2026-11-25T08:00:00Z") }));
  const r = await processTaskReminders(db, now);
  assert.ok(r.soon >= 1);
  // Neha (IST): it's 10:30 the day after → reminded. Ravi (New York): it's midnight → not yet
  const notes = await db.select().from(schema.notifications).where(and(eq(schema.notifications.kind, "task.overdue"), eq(schema.notifications.organizationId, A)));
  const forLate = notes.filter((n) => n.url?.endsWith(`JD-${late.number}`));
  assert.deepEqual(forLate.map((n) => n.userId).sort(), [neha]);
  const r2 = await processTaskReminders(db, new Date("2026-11-26T15:30:00Z")); // 10:30 New York
  assert.ok(r2.overdue >= 1);
  const after2 = (await db.select().from(schema.notifications).where(and(eq(schema.notifications.kind, "task.overdue"), eq(schema.notifications.organizationId, A)))).filter((n) => n.url?.endsWith(`JD-${late.number}`));
  assert.deepEqual(after2.map((n) => n.userId).sort(), [neha, ravi].sort());
  assert.ok((await db.query.tasks.findFirst({ where: eq(schema.tasks.id, late.id) }))!.overdueNotifiedAt);
  void soon;
});

test("lead follow-up becomes a task and finishing it clears the follow-up", async () => {
  await db.insert(schema.leadSources).values({ id: `tsrc_${run}`, organizationId: A, name: "Junkyard Gold", short: "JG", domain: "jg.test", secret: "x" });
  const [lead] = await db.insert(schema.leads).values({ organizationId: A, sourceId: `tsrc_${run}`, externalId: "L1", number: 5001, name: "Sarah", assignedTo: ravi, followUpAt: new Date("2026-11-28T14:00:00Z") }).returning();
  await withOrg(A, (tx) => syncLeadFollowUpTask(tx, newTaskEffects(), lead!.id, act(boss)));
  const task = await db.query.tasks.findFirst({ where: eq(schema.tasks.leadId, lead!.id) });
  assert.equal(task!.title, "Follow up: Sarah (JG)");
  // Customer details stay as private as the lead itself (D06): the assignee sees it, other agents don't
  assert.ok(await withOrg(A, async (tx) => findTask(tx, A, await viewerFor(tx, A, ravi, "member"), task!.id)));
  assert.equal(await withOrg(A, async (tx) => findTask(tx, A, await viewerFor(tx, A, neha, "member"), task!.id)), null);
  const fx = newTaskEffects();
  await withOrg(A, async (tx) => setStatus(tx, fx, (await getTaskForUpdate(tx, task!.id))!, "done", act(ravi)));
  assert.equal((await db.query.leads.findFirst({ where: eq(schema.leads.id, lead!.id) }))!.followUpAt, null);
  assert.deepEqual(fx.leadSync, [lead!.id]);
});

test("automations: when overdue → notify team managers", async () => {
  await db.insert(schema.taskAutomations).values({ organizationId: A, name: "Overdue → manager", rule: { when: { type: "overdue" }, then: { type: "notify", to: "team_managers" } } });
  const t = await withOrg(A, (tx) => createTask(tx, newTaskEffects(), A, act(boss), { title: "Late night task", assigneeIds: [neha], dueAt: new Date("2026-11-20T08:00:00Z") }));
  await processTaskReminders(db, new Date("2026-11-26T06:00:00Z"));
  const n = await db.select().from(schema.notifications).where(and(eq(schema.notifications.userId, mgr), eq(schema.notifications.kind, "task.automation")));
  assert.ok(n.some((x) => x.url?.endsWith(`JD-${t.number}`)));
  void teamId;
});
