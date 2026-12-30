/** Phase 5 integration tests (Home inbox, search permissions, dashboard scope, activity) — need a migrated, disposable DATABASE_URL. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import { closeDb, getDb, schema, withOrg } from "../src/index";
import { createChannel, markRead, newChatEffects, openDirect, sendMessage, toggleReaction, unreadBadge } from "../src/chat/index";
import { createTask, getTaskForUpdate, newTaskEffects, setStatus, viewerFor } from "../src/tasks/index";
import {
  activityTypesFor, activityUnread, dashboardScope, dayBounds, followedThreads, lastActive, listActivity, listOrgEvents, markThreadRead, messagesForSummary, needsYou, peopleStats,
  searchEverything, searchableTypes, snoozeItem,
} from "../src/home/index";

const db = getDb();
const run = Date.now().toString(36);
const A = `horg_a_${run}`, B = `horg_b_${run}`;
const boss = `hu_boss_${run}`, mgr = `hu_mgr_${run}`, ana = `hu_ana_${run}`, kar = `hu_kar_${run}`, gue = `hu_gue_${run}`, other = `hu_oth_${run}`;
const SRC = `hsrc_${run}`;
const on = { leadsOn: true, tasksOn: true };
const V = (uid: string, role: string) => withOrg(A, (tx) => viewerFor(tx, A, uid, role));
let pub = "", priv = "", teamId = "";

before(async () => {
  await db.insert(schema.organizations).values([{ id: A, name: "A", slug: `ha-${run}` }, { id: B, name: "B", slug: `hb-${run}` }]);
  await db.insert(schema.users).values([
    { id: boss, name: "Boss Admin", email: `boss-${run}@t.test` }, { id: mgr, name: "Mona Manager", email: `mgr-${run}@t.test` },
    { id: ana, name: "Ananya", email: `ana-${run}@t.test` }, { id: kar, name: "Karan", email: `kar-${run}@t.test` },
    { id: gue, name: "Gita Guest", email: `gue-${run}@t.test` }, { id: other, name: "Other Org", email: `oth-${run}@t.test` },
  ]);
  await db.insert(schema.members).values([
    { id: `hm1${run}`, organizationId: A, userId: boss, role: "admin" }, { id: `hm2${run}`, organizationId: A, userId: mgr, role: "manager" },
    { id: `hm3${run}`, organizationId: A, userId: ana, role: "member" }, { id: `hm4${run}`, organizationId: A, userId: kar, role: "member" },
    { id: `hm5${run}`, organizationId: A, userId: gue, role: "guest" }, { id: `hm6${run}`, organizationId: B, userId: other, role: "owner" },
  ]);
  await db.insert(schema.leadSources).values({ id: SRC, organizationId: A, name: "Junkyard Gold", short: "JG", domain: "junkyardgold.com", secret: "s" });
  await withOrg(A, async (tx) => {
    const fx = newChatEffects();
    pub = (await createChannel(tx, fx, { organizationId: A, createdBy: boss, creatorRole: "admin", name: `pricing-${run}`, kind: "channel", memberIds: [ana, mgr] })).id;
    priv = (await createChannel(tx, fx, { organizationId: A, createdBy: boss, creatorRole: "admin", name: `secret-pricing-${run}`, kind: "private", memberIds: [mgr] })).id;
    const [team] = await tx.insert(schema.teams).values({ organizationId: A, name: `Night ${run}` }).returning();
    teamId = team!.id;
    await tx.insert(schema.teamMembers).values([{ organizationId: A, teamId, userId: mgr, role: "manager" }, { organizationId: A, teamId, userId: ana, role: "member" }]);
  });
});
after(() => closeDb());

test("dayBounds: today and Monday in the person's own time zone", () => {
  const now = new Date("2026-11-25T20:30:00Z"); // Thu 26 Nov 02:00 in IST, Wed 25 Nov 15:30 in New York
  const ist = dayBounds("Asia/Kolkata", now);
  assert.equal(ist.start.toISOString(), "2026-11-25T18:30:00.000Z");
  assert.equal(ist.end.toISOString(), "2026-11-26T18:30:00.000Z");
  assert.equal(ist.weekStart.toISOString(), "2026-11-22T18:30:00.000Z"); // Mon 23 Nov 00:00 IST
  const ny = dayBounds("America/New_York", now);
  assert.equal(ny.start.toISOString(), "2026-11-25T05:00:00.000Z");
  // Settings → Appearance → Week starts on Sunday
  assert.equal(dayBounds("Asia/Kolkata", now, "sun").weekStart.toISOString(), "2026-11-21T18:30:00.000Z"); // Sun 22 Nov 00:00 IST
  assert.equal(dayBounds("Asia/Kolkata", new Date("2026-11-22T06:30:00Z"), "sun").weekStart.toISOString(), "2026-11-21T18:30:00.000Z"); // on the Sunday itself
});

test("Needs you: unopened mentions only (no ordinary DMs); opening, replying, reacting and snoozing clear them", async () => {
  const fx = newChatEffects();
  const m1 = await withOrg(A, (tx) => sendMessage(tx, fx, { conversationId: pub, authorId: ana, body: `<@${boss}> can we move the GST note above the price?` }));
  const m2 = await withOrg(A, (tx) => sendMessage(tx, fx, { conversationId: pub, authorId: ana, body: `<@${boss}> and the logo?` }));
  const dm = await withOrg(A, (tx) => openDirect(tx, fx, A, kar, [boss]));
  await withOrg(A, (tx) => sendMessage(tx, fx, { conversationId: dm.id, authorId: kar, body: "Can we sync on hiring?" }));
  const bv = await V(boss, "admin");
  let items = await withOrg(A, (tx) => needsYou(tx, A, bv, on));
  assert.deepEqual(items.filter((i) => i.kind === "mention").map((i) => i.key).sort(), [`mention:${m1.id}`, `mention:${m2.id}`].sort());
  // an ordinary direct message is not listed: it shows as unread in Chats
  assert.equal(items.filter((i) => i.kind === "dm").length, 0);
  // a reaction acknowledges m2; snooze m1
  await withOrg(A, (tx) => toggleReaction(tx, fx, m2.id, boss, "👍"));
  await withOrg(A, (tx) => snoozeItem(tx, A, boss, `mention:${m1.id}`, new Date(Date.now() + 3600_000)));
  items = await withOrg(A, (tx) => needsYou(tx, A, bv, on));
  assert.equal(items.length, 0);
  // a new mention shows until the chat is opened (read)
  const m3 = await withOrg(A, (tx) => sendMessage(tx, fx, { conversationId: pub, authorId: ana, body: `<@${boss}> one more thing` }));
  items = await withOrg(A, (tx) => needsYou(tx, A, bv, on));
  assert.deepEqual(items.map((i) => i.key), [`mention:${m3.id}`]);
  await withOrg(A, (tx) => markRead(tx, fx, pub, boss, m3.seq));
  items = await withOrg(A, (tx) => needsYou(tx, A, bv, on));
  assert.equal(items.length, 0);
  // replying in the channel answers a mention too
  await withOrg(A, (tx) => sendMessage(tx, fx, { conversationId: pub, authorId: ana, body: `<@${boss}> and the footer?` }));
  assert.equal((await withOrg(A, (tx) => needsYou(tx, A, bv, on))).length, 1);
  await withOrg(A, (tx) => sendMessage(tx, fx, { conversationId: pub, authorId: boss, body: "Done." }));
  items = await withOrg(A, (tx) => needsYou(tx, A, bv, on));
  assert.equal(items.length, 0);
  // other org sees none of it
  const ov = await withOrg(B, (tx) => viewerFor(tx, B, other, "owner"));
  assert.equal((await withOrg(B, (tx) => needsYou(tx, B, ov, on))).length, 0);
});

test("Needs you: reviews and late leads (only with the leads module)", async () => {
  const t = await withOrg(A, (tx) => createTask(tx, newTaskEffects(), A, { id: mgr, label: "Mona" }, { title: "Refund policy page", assigneeIds: [ana], reviewerId: mgr, requiresReview: true }));
  await withOrg(A, async (tx) => setStatus(tx, newTaskEffects(), (await getTaskForUpdate(tx, t.id))!, "done", { id: ana, label: "Ananya" }));
  const now = Date.now();
  await withOrg(A, (tx) =>
    tx.insert(schema.leads).values([
      { organizationId: A, sourceId: SRC, externalId: `late-${run}`, number: 1, name: "Sarah Collins", partType: "Engine", timed: true, assignedTo: mgr, receivedAt: new Date(now - 20 * 60000), replyDueAt: new Date(now - 5 * 60000) },
      { organizationId: A, sourceId: SRC, externalId: `far-${run}`, number: 2, name: "Not yet", timed: true, assignedTo: mgr, replyDueAt: new Date(now + 30 * 60000) },
      { organizationId: A, sourceId: SRC, externalId: `ana-${run}`, number: 3, name: "Ananya's lead", vehicle: "2015 Honda Accord", timed: false, assignedTo: ana },
    ]),
  );
  const mv = await V(mgr, "manager");
  const items = await withOrg(A, (tx) => needsYou(tx, A, mv, on));
  assert.ok(items.some((i) => i.kind === "review" && i.taskId === t.id));
  const leads = items.filter((i) => i.kind === "lead");
  assert.equal(leads.length, 1);
  assert.equal(leads[0]!.late, true);
  assert.equal(items[0]!.kind, "lead"); // late leads first
  assert.equal((await withOrg(A, (tx) => needsYou(tx, A, mv, { ...on, leadsOn: false }))).filter((i) => i.kind === "lead").length, 0);
});

test("Search respects private channels, guests and lead visibility", async () => {
  const fx = newChatEffects();
  await withOrg(A, (tx) => sendMessage(tx, fx, { conversationId: priv, authorId: mgr, body: "Secret pricing for Accord engines" }));
  await withOrg(A, (tx) => sendMessage(tx, fx, { conversationId: pub, authorId: ana, body: "Public pricing for Accord engines" }));
  await withOrg(A, (tx) => createTask(tx, newTaskEffects(), A, { id: boss, label: "Boss" }, { title: "Accord engine quote", assigneeIds: [kar] }));
  const s = async (uid: string, role: string, q: string) => withOrg(A, async (tx) => searchEverything(tx, A, await viewerFor(tx, A, uid, role), { q }, on));

  const ana1 = await s(ana, "member", "Accord");
  assert.deepEqual(ana1.messages.map((m) => m.body), ["Public pricing for Accord engines"]); // not the private channel
  assert.deepEqual(ana1.leads.map((l) => l.name), ["Ananya's lead"]); // members: only their own leads
  assert.equal(ana1.tasks.length, 0); // not involved in the task
  const ch = await s(ana, "member", "pricing");
  assert.deepEqual(ch.channels.map((c) => c.name), [`pricing-${run}`]); // can't see the private one

  const mgr1 = await s(mgr, "manager", "Accord");
  assert.equal(mgr1.messages.length, 2);
  assert.ok(mgr1.leads.length >= 1); // managers see all leads
  assert.equal((await s(mgr, "manager", "pricing")).channels.length, 2);

  const boss1 = await s(boss, "admin", "Accord");
  assert.equal(boss1.tasks.length, 1);

  // guest: no tasks, no leads, no public channels they aren't in, only people they share a conversation with
  assert.deepEqual(searchableTypes("guest", on), ["messages", "files", "people", "channels"]);
  const g = await s(gue, "guest", "Accord");
  assert.equal(g.messages.length + g.tasks.length + g.leads.length, 0);
  assert.equal((await s(gue, "guest", "pricing")).channels.length, 0);
  assert.deepEqual((await s(gue, "guest", "a")).people.map((p) => p.id), [gue]);
  // leads switched off → no leads for anyone
  const off = await withOrg(A, async (tx) => searchEverything(tx, A, await viewerFor(tx, A, boss, "admin"), { q: "Accord" }, { leadsOn: false, tasksOn: true }));
  assert.equal(off.leads.length, 0);
  // from / date filters
  const filtered = await withOrg(A, async (tx) => searchEverything(tx, A, await viewerFor(tx, A, mgr, "manager"), { q: "Accord", from: ana, after: new Date(Date.now() - 3600_000), before: new Date(Date.now() + 60_000) }, on));
  assert.deepEqual(filtered.messages.map((m) => m.body), ["Public pricing for Accord engines"]);
  const future = await withOrg(A, async (tx) => searchEverything(tx, A, await viewerFor(tx, A, mgr, "manager"), { q: "Accord", after: new Date(Date.now() + 3600_000) }, on));
  assert.equal(future.messages.length, 0);
  assert.ok(!off.types.includes("leads"));
});

test("Dashboard scope: managers see direct reports only; admins everyone (no guests); members their team-mates; guests nobody", async () => {
  const m = await withOrg(A, (tx) => dashboardScope(tx, A, mgr, "manager"));
  assert.deepEqual(m, { mode: "reports", userIds: [ana] });
  const a = await withOrg(A, (tx) => dashboardScope(tx, A, boss, "admin"));
  assert.equal(a.mode, "everyone");
  assert.deepEqual([...a.userIds].sort(), [ana, boss, kar, mgr].sort());
  // A member only gets here with "See the manager dashboards" (Settings → Roles, 2026-12-09): their own teams' people
  const ks = await withOrg(A, (tx) => dashboardScope(tx, A, kar, "member"));
  assert.equal(ks.mode, "reports");
  assert.ok(!ks.userIds.includes(kar) && !ks.userIds.includes(gue));
  assert.deepEqual(await withOrg(A, (tx) => dashboardScope(tx, A, gue, "guest")), { mode: "none", userIds: [] });
  // a manager without teams has no reports
  await db.insert(schema.users).values({ id: `hu_m2_${run}`, name: "M2", email: `m2-${run}@t.test` });
  assert.deepEqual((await withOrg(A, (tx) => dashboardScope(tx, A, `hu_m2_${run}`, "manager"))).userIds, []);

  const stats = await withOrg(A, (tx) => peopleStats(tx, A, [ana, kar], { since: new Date(Date.now() - 7 * 86400000), leadsOn: true }));
  const ananya = stats.find((x) => x.userId === ana)!;
  assert.equal(ananya.doneWeek, 0); // the review task is waiting, not done
  assert.equal(ananya.inReview, 1);
  assert.deepEqual(ananya.teams, [`Night ${run}`]);
  assert.equal(stats.find((x) => x.userId === kar)!.open, 1);
  const active = await lastActive(db, A, [ana, gue]);
  assert.ok(active.get(ana)); // she sent messages
  assert.equal(active.get(gue), undefined);
});

test("Threads you follow + summary input (never DMs, members only)", async () => {
  const fx = newChatEffects();
  const root = await withOrg(A, (tx) => sendMessage(tx, fx, { conversationId: pub, authorId: boss, body: "Offsite on 5 Dec?" }));
  await withOrg(A, (tx) => sendMessage(tx, fx, { conversationId: pub, authorId: ana, body: "Works for me", threadRootId: root.id }));
  await withOrg(A, (tx) => sendMessage(tx, fx, { conversationId: pub, authorId: mgr, body: "Me too", threadRootId: root.id }));
  let threads = await withOrg(A, (tx) => followedThreads(tx, A, boss));
  const t = threads.find((x) => x.rootId === root.id);
  assert.equal(t?.newCount, 2);
  assert.deepEqual(t!.authors.map((a) => a.name).sort(), ["Ananya", "Mona Manager"]);

  const sum = await withOrg(A, (tx) => messagesForSummary(tx, boss, { conversationId: pub, threadRootId: root.id }));
  assert.equal(sum?.unread, true);
  assert.deepEqual(sum!.messages.map((m) => m.text), ["Offsite on 5 Dec?", "Works for me", "Me too"]);
  await withOrg(A, (tx) => markThreadRead(tx, root.id, boss));
  threads = await withOrg(A, (tx) => followedThreads(tx, A, boss));
  assert.ok(!threads.some((x) => x.rootId === root.id));

  assert.equal(await withOrg(A, (tx) => messagesForSummary(tx, kar, { conversationId: priv })), null); // not a member
  const dm = await withOrg(A, (tx) => openDirect(tx, fx, A, kar, [boss]));
  assert.equal(await withOrg(A, (tx) => messagesForSummary(tx, boss, { conversationId: dm.id })), null); // never DMs
  const chan = await withOrg(A, (tx) => messagesForSummary(tx, ana, { conversationId: pub }));
  assert.ok(chan && chan.messages.length > 0 && chan.messages.every((m) => !m.text.includes("<@")));
});

test("Activity filters, unread counts (messages excluded, reactions/reminders/task.mention kept)", async () => {
  const N = (kind: string, read = false, extra?: { url?: string; body?: string }) => ({
    organizationId: A,
    userId: gue,
    kind,
    title: kind,
    body: extra?.body ?? null,
    url: extra?.url ?? null,
    readAt: read ? new Date() : null,
  });
  await withOrg(A, (tx) =>
    tx.insert(schema.notifications).values([
      // Chat message kinds — must NOT appear in Activity or its unread counts
      N("chat.mention"),
      N("chat.thread"),
      N("chat.dm"),
      N("chat.message"),
      N("chat.keyword"),
      N("chat.dm", true),
      // Non-message kinds — MUST appear in Activity
      N("task.assigned"),
      N("task.overdue"),
      N("task.mention"),
      N("lead.missed"),
      N("chat.reaction"),
      N("chat.reminder"),
      N("system.test"),
      N("task.completed", true),
    ]),
  );

  const c = await withOrg(A, (tx) => activityUnread(tx, A, gue));
  assert.deepEqual(c, { all: 6, team: 0, mentions: 1, tasks: 3, leads: 0, reactions: 1, bell: 6 });
  assert.equal(c.all, c.bell);

  const all = await withOrg(A, (tx) => listActivity(tx, A, gue, { type: "all" }));
  assert.equal(all.rows.length, 7); // 6 unread + 1 read task.completed; no chat messages, no lead alerts
  assert.ok(!all.rows.some((r) => r.kind.startsWith("lead.")));
  assert.ok(!all.rows.some((r) => ["chat.dm", "chat.mention", "chat.thread", "chat.message", "chat.keyword"].includes(r.kind)));
  assert.ok(all.rows.some((r) => r.kind === "chat.reaction"));
  assert.ok(all.rows.some((r) => r.kind === "chat.reminder"));
  assert.ok(all.rows.some((r) => r.kind === "task.mention"));

  const mentions = await withOrg(A, (tx) => listActivity(tx, A, gue, { type: "mentions" }));
  assert.deepEqual(mentions.rows.map((r) => r.kind), ["task.mention"]); // chat.mention & chat.keyword excluded

  const tasks = await withOrg(A, (tx) => listActivity(tx, A, gue, { type: "tasks" }));
  assert.deepEqual(tasks.rows.map((r) => r.kind).sort(), ["task.assigned", "task.completed", "task.mention", "task.overdue"]);

  const reactions = await withOrg(A, (tx) => listActivity(tx, A, gue, { type: "reactions" }));
  assert.deepEqual(reactions.rows.map((r) => r.kind), ["chat.reaction"]);

  const unreadAll = await withOrg(A, (tx) => listActivity(tx, A, gue, { type: "all", unreadOnly: true }));
  assert.equal(unreadAll.rows.length, 6);
  assert.ok(!unreadAll.rows.some((r) => ["chat.dm", "chat.mention", "chat.thread", "chat.message", "chat.keyword"].includes(r.kind)));

  // Legacy filter values (e.g. from older mobile builds) must never leak message notifications
  const legacyDms = await withOrg(A, (tx) => listActivity(tx, A, gue, { type: "dms" as never }));
  assert.ok(!legacyDms.rows.some((r) => r.kind === "chat.dm"));

  const page = await withOrg(A, (tx) => listActivity(tx, A, gue, { type: "all", limit: 4 }));
  assert.equal(page.rows.length, 4);
  assert.equal(page.more, true);

  // activityTypesFor no longer advertises "threads" or "dms"
  const adminTypes = activityTypesFor("admin", { team: true, tasksOn: true });
  assert.deepEqual(adminTypes, ["all", "team", "mentions", "tasks", "reactions"]);
  const guestTypes = activityTypesFor("guest", { team: true, tasksOn: true });
  assert.deepEqual(guestTypes, ["all", "mentions", "reactions"]);
});

test("Chat messages still create notifications & unreadBadge independently while staying out of Activity", async () => {
  const baselineUnread = (await withOrg(A, (tx) => activityUnread(tx, A, kar))).all;
  const dm = await withOrg(A, (tx) => openDirect(tx, newChatEffects(), A, boss, [kar]));
  const fx = newChatEffects();
  const m = await withOrg(A, (tx) => sendMessage(tx, fx, { conversationId: dm.id, authorId: boss, body: `Hey <@${kar}> check this` }));
  assert.equal(fx.notifications.length, 1);

  // Chat unread badge + notifications row still exist for push & email digest
  const rawNotifs = await db.select().from(schema.notifications).where(eq(schema.notifications.userId, kar));
  assert.ok(rawNotifs.some((n) => n.kind === "chat.dm" || n.kind === "chat.mention"));
  const badgeBefore = await withOrg(A, (tx) => unreadBadge(tx, A, kar));
  assert.ok(badgeBefore >= 1);

  // But Activity for Karan must NOT show that chat DM/mention or bump Activity unread count
  const actBefore = await withOrg(A, (tx) => listActivity(tx, A, kar, { type: "all" }));
  assert.ok(!actBefore.rows.some((r) => ["chat.dm", "chat.mention", "chat.thread", "chat.message", "chat.keyword"].includes(r.kind)));
  const countsBefore = await withOrg(A, (tx) => activityUnread(tx, A, kar));
  assert.equal(countsBefore.all, baselineUnread);

  // Reading the DM clears chat unreadBadge & marks the underlying notification read for email digest
  await withOrg(A, (tx) => markRead(tx, newChatEffects(), dm.id, kar, m.seq));
  const rawAfterRead = await db.select().from(schema.notifications).where(and(eq(schema.notifications.userId, kar), eq(schema.notifications.url, `/chat/${dm.id}?m=${m.id}`)));
  assert.ok(rawAfterRead.length >= 1 && rawAfterRead.every((n) => n.readAt !== null));

  // Reaction to Karan's reply DOES appear in Activity
  const reply = await withOrg(A, (tx) => sendMessage(tx, newChatEffects(), { conversationId: dm.id, authorId: kar, body: "On it" }));
  await withOrg(A, (tx) => toggleReaction(tx, newChatEffects(), reply.id, boss, "👍"));
  const actAfter = await withOrg(A, (tx) => listActivity(tx, A, kar, { type: "all" }));
  assert.equal(actAfter.rows[0]!.kind, "chat.reaction");
  assert.equal((await withOrg(A, (tx) => activityUnread(tx, A, kar))).all, baselineUnread + 1);
});

test("Activity → Team: what others did, only what the viewer may see, never unread, no doubles", async () => {
  const actor = (id: string) => ({ id, label: id });
  const act = async (uid: string, title: string, to: "done" | "in_progress") => {
    const t = await withOrg(A, (tx) => createTask(tx, newTaskEffects(), A, actor(uid), { title, assigneeIds: [uid] }));
    await withOrg(A, async (tx) => setStatus(tx, newTaskEffects(), (await getTaskForUpdate(tx, t.id))!, to, actor(uid)));
    return t;
  };
  await act(ana, `Ship gearbox ${run}`, "done");
  await act(kar, `Karan private job ${run}`, "done");
  await act(boss, `Boss own job ${run}`, "done");
  const [lead] = await db.select().from(schema.leads).where(eq(schema.leads.organizationId, A)).limit(1);
  await db.insert(schema.leadSales).values({ organizationId: A, externalId: `S-${run}`, leadId: lead!.id, matchedBy: "phone", amount: 450, orderDay: "2026-12-30", soldAt: new Date() });
  await db.insert(schema.auditLog).values([
    { organizationId: A, actorUserId: kar, action: "leads.deleted", data: { lead: "LD-1" } },
    { organizationId: A, actorUserId: kar, action: "auth.sign_in" },
    { organizationId: A, actorUserId: mgr, action: "chat.channel_created", data: { name: "secret", kind: "private" } },
    { organizationId: B, actorUserId: other, action: "member.joined" },
  ]);
  const feed = async (uid: string, role: string, type: "team" | "all" = "team", more: { before?: Date; limit?: number; unreadOnly?: boolean } = {}) => {
    const viewer = await V(uid, role);
    const orgEvents = await listOrgEvents(db, A, { viewer, leadsOn: true }, more);
    return withOrg(A, (tx) => listActivity(tx, A, uid, { type, team: { viewer, ...on, orgEvents }, ...more }));
  };
  const b = (await feed(boss, "admin")).rows;
  const has = (rows: typeof b, x: string) => rows.some((r) => `${r.title} ${r.body}`.includes(x));
  assert.ok(b.some((r) => r.kind === "team.done" && r.title === "Ananya finished a task" && r.body === `Ship gearbox ${run}`));
  assert.ok(has(b, "New sale · $450") && has(b, "Junkyard Gold"));
  assert.ok(has(b, "Karan deleted a lead LD-1"));
  assert.ok(!has(b, "Boss own job") && !has(b, "secret") && !has(b, "Other Org") && b.every((r) => r.readAt && r.kind.startsWith("team.")));
  // A manager: their own people's tasks, nothing about sales or deleted leads
  const m = (await feed(mgr, "manager")).rows;
  assert.ok(has(m, "Ship gearbox") && !has(m, "Karan private job") && !has(m, "New sale") && !has(m, "deleted a lead"));
  // Mixed into All in time order; left out of "Unread only"; pages without gaps or repeats
  const all = (await feed(boss, "admin", "all")).rows;
  assert.ok(has(all, "Ship gearbox") && all.every((r, i) => !i || all[i - 1]!.createdAt >= r.createdAt));
  assert.ok(!(await feed(boss, "admin", "all", { unreadOnly: true })).rows.some((r) => r.kind.startsWith("team.")));
  const p1 = await feed(boss, "admin", "team", { limit: 2 });
  assert.ok(p1.more);
  const p2 = await feed(boss, "admin", "team", { before: p1.rows.at(-1)!.createdAt });
  assert.deepEqual([...p1.rows, ...p2.rows].map((r) => r.id), b.map((r) => r.id));
  // Told personally that Ananya finished a task you made: one line, not two
  const t = await withOrg(A, (tx) => createTask(tx, newTaskEffects(), A, actor(boss), { title: `Asked ${run}`, assigneeIds: [ana] }));
  await withOrg(A, async (tx) => setStatus(tx, newTaskEffects(), (await getTaskForUpdate(tx, t.id))!, "done", actor(ana)));
  assert.deepEqual((await feed(boss, "admin", "all")).rows.filter((r) => r.body?.includes(`Asked ${run}`)).map((r) => r.kind), ["task.completed"]);
});
