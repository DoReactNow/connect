/** Tasks/Home UI pass (migration 0017): send-back requests, who-did-it on notifications, Home "assigned you", week strip, dashboard. Needs a migrated, disposable DATABASE_URL. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import { closeDb, getDb, schema, withOrg } from "../src/index";
import { createTask, dashboardCsv, dashboardData, getTaskForUpdate, newTaskEffects, requestChange, resolveChange, setStatus, updateTask, viewerFor, type Actor } from "../src/tasks/index";
import { listActivity, needsYou, weekOf } from "../src/home/index";

const db = getDb();
const run = Date.now().toString(36);
const A = `uorg_${run}`;
const boss = `uu_boss_${run}`, priya = `uu_priya_${run}`, ravi = `uu_ravi_${run}`;
const act = (id: string, label = id): Actor => ({ id, label });
const V = (uid: string, role: string) => withOrg(A, (tx) => viewerFor(tx, A, uid, role));

before(async () => {
  await db.insert(schema.organizations).values({ id: A, name: "U", slug: `u-${run}` });
  await db.insert(schema.users).values([
    { id: boss, name: "Boss Owner", email: `b-${run}@t.test` }, { id: priya, name: "Priya Sharma", email: `p-${run}@t.test` }, { id: ravi, name: "Ravi Kumar", email: `r-${run}@t.test` },
  ]);
  await db.insert(schema.members).values([
    { id: `um1${run}`, organizationId: A, userId: boss, role: "owner" }, { id: `um2${run}`, organizationId: A, userId: priya, role: "member" }, { id: `um3${run}`, organizationId: A, userId: ravi, role: "member" },
  ]);
  await db.insert(schema.orgSettings).values({ organizationId: A, taskPrefix: "CX" });
});
after(() => closeDb());

test("assignee sends back for more time; reviewer accepts the new date", async () => {
  const due = new Date(Date.now() + 86400_000);
  const t = await withOrg(A, (tx) => createTask(tx, newTaskEffects(), A, act(priya), { title: "Pricing copy", assigneeIds: [ravi], reviewerId: priya, dueAt: due }));
  // only an assignee can send it back
  await assert.rejects(withOrg(A, async (tx) => requestChange(tx, newTaskEffects(), (await getTaskForUpdate(tx, t.id))!, act(boss), { type: "need_info", reason: "?" })), /assigned/);
  const later = new Date(due.getTime() + 2 * 86400_000);
  const fx = newTaskEffects();
  await withOrg(A, async (tx) => requestChange(tx, fx, (await getTaskForUpdate(tx, t.id))!, act(ravi, "Ravi"), { type: "more_time", reason: "Legal hasn't replied", proposedDueAt: later }));
  assert.equal(fx.notifications.length, 1); // Priya
  const n = await db.query.notifications.findFirst({ where: and(eq(schema.notifications.userId, priya), eq(schema.notifications.kind, "task.change_request")) });
  assert.equal(n?.actorId, ravi);
  // Ravi can't answer his own request; Priya can
  await assert.rejects(withOrg(A, async (tx) => resolveChange(tx, newTaskEffects(), (await getTaskForUpdate(tx, t.id))!, act(ravi), true)), /reviewer/);
  await withOrg(A, async (tx) => resolveChange(tx, newTaskEffects(), (await getTaskForUpdate(tx, t.id))!, act(priya, "Priya"), true));
  const after = await withOrg(A, (tx) => getTaskForUpdate(tx, t.id));
  assert.equal(after!.changeRequest, null);
  assert.equal(after!.dueAt!.getTime(), later.getTime());
  const done = await db.query.notifications.findFirst({ where: and(eq(schema.notifications.userId, ravi), eq(schema.notifications.kind, "task.change_accepted")) });
  assert.ok(done);
});

test("due date change notifies assignees; estimate and time logged are saved", async () => {
  const t = await withOrg(A, (tx) => createTask(tx, newTaskEffects(), A, act(boss), { title: "Invoice template", assigneeIds: [ravi] }));
  const fx = newTaskEffects();
  await withOrg(A, async (tx) => updateTask(tx, fx, (await getTaskForUpdate(tx, t.id))!, act(boss, "Boss"), { dueAt: new Date(Date.now() + 3600_000), estimateMinutes: 240, loggedMinutes: 150 }));
  assert.equal(fx.notifications.length, 1);
  const row = await withOrg(A, (tx) => getTaskForUpdate(tx, t.id));
  assert.equal(row!.estimateMinutes, 240);
  assert.equal(row!.loggedMinutes, 150);
  const { rows } = await withOrg(A, (tx) => listActivity(tx, A, ravi, { type: "tasks" }));
  const dueRow = rows.find((r) => r.kind === "task.due_changed");
  assert.equal(dueRow?.actorId, boss);
  assert.equal(dueRow?.actorName, "Boss Owner");
});

test("Home: 'assigned you a task' only when asked for, and gone once started", async () => {
  const t = await withOrg(A, (tx) => createTask(tx, newTaskEffects(), A, act(boss), { title: "Review launch checklist", assigneeIds: [priya] }));
  const v = await V(priya, "member");
  const plain = await withOrg(A, (tx) => needsYou(tx, A, v, { leadsOn: false, tasksOn: true }));
  assert.ok(!plain.some((i) => i.kind === "assigned")); // phone API unchanged
  const items = await withOrg(A, (tx) => needsYou(tx, A, v, { leadsOn: false, tasksOn: true, includeAssigned: true }));
  const it = items.find((i) => i.kind === "assigned" && i.taskId === t.id);
  assert.equal(it?.actorId, boss);
  assert.equal(it?.context, `CX-${t.number}`);
  await withOrg(A, async (tx) => setStatus(tx, newTaskEffects(), (await getTaskForUpdate(tx, t.id))!, "in_progress", act(priya)));
  const again = await withOrg(A, (tx) => needsYou(tx, A, v, { leadsOn: false, tasksOn: true, includeAssigned: true }));
  assert.ok(!again.some((i) => i.taskId === t.id));
});

test("week strip is Monday to Sunday and moves by weeks", async () => {
  const v = await V(ravi, "member");
  const tz = "Asia/Kolkata";
  const now = new Date("2026-11-25T06:00:00Z"); // Wednesday in India
  const w0 = await withOrg(A, (tx) => weekOf(tx, A, v, tz, 0, now));
  assert.equal(w0.length, 7);
  assert.equal(new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short" }).format(w0[0]!.start), "Mon");
  assert.equal(new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(w0[0]!.start), "2026-11-23");
  const w1 = await withOrg(A, (tx) => weekOf(tx, A, v, tz, 1, now));
  assert.equal(new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(w1[0]!.start), "2026-11-30");
});

test("dashboard numbers, project filter and CSV", async () => {
  const [p] = await db.insert(schema.projects).values({ organizationId: A, name: `Billing ${run}`, color: "#F97316", visibility: "org", createdBy: boss }).returning();
  await withOrg(A, (tx) => createTask(tx, newTaskEffects(), A, act(boss), { title: "=HYPERLINK overdue", assigneeIds: [ravi], projectId: p!.id, dueAt: new Date(Date.now() - 2 * 86400_000), priority: "urgent" }));
  const v = await V(boss, "owner");
  const all = await withOrg(A, (tx) => dashboardData(tx, A, v, { period: "week" }));
  const only = await withOrg(A, (tx) => dashboardData(tx, A, v, { period: "quarter", projectId: p!.id }));
  assert.ok(all.kpi.open >= only.kpi.open);
  assert.equal(only.kpi.open, 1);
  assert.equal(only.kpi.overdue, 1);
  const r = only.people.find((x) => x.userId === ravi)!;
  assert.equal(r.overdue, 1);
  assert.match(r.urgentKey ?? "", /^CX-\d+$/);
  const csv = dashboardCsv(only, "Quarter");
  assert.match(csv.split("\r\n")[0]!, /^Person,Email,Open,Overdue/);
  assert.ok(!/,=HYPERLINK/.test(csv)); // spreadsheet formulas are neutralised
});

test("Catch up 'since you were last active' and the Activity preview's reply target", async () => {
  const { createChannel, newChatEffects, sendMessage } = await import("../src/chat/index");
  const { activityPreview, unreadSince } = await import("../src/home/index");
  const fx = newChatEffects();
  const ch = await withOrg(A, (tx) => createChannel(tx, fx, { organizationId: A, createdBy: boss, creatorRole: "owner", name: `launch-${run}`, kind: "channel", memberIds: [priya] }));
  assert.equal(await withOrg(A, (tx) => unreadSince(tx, priya, [])), null);
  const root = await withOrg(A, (tx) => sendMessage(tx, fx, { conversationId: ch.id, authorId: boss, body: "Draft attached" }));
  const reply = await withOrg(A, (tx) => sendMessage(tx, fx, { conversationId: ch.id, authorId: boss, body: `<@${priya}> thoughts?`, threadRootId: root.id }));
  const since = await withOrg(A, (tx) => unreadSince(tx, priya, [ch.id]));
  assert.ok(since && Math.abs(since.getTime() - new Date(root.createdAt as unknown as string).getTime()) < 1000);
  const pv = await withOrg(A, (tx) => activityPreview(tx, A, priya, `/chat/${ch.id}?m=${reply.id}`));
  assert.equal(pv?.replyThreadId, root.id); // a reply from Activity goes into the thread
  const pv2 = await withOrg(A, (tx) => activityPreview(tx, A, priya, `/chat/${ch.id}?m=${root.id}`));
  assert.equal(pv2?.replyThreadId, root.id); // thread root with replies → its thread
});
