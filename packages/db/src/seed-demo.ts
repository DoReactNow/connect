/**
 * Extra demo data (local / CI only) so every feature has something to look at and test:
 * teams + locations, time zones, projects of every kind, tasks in every state, review, dependencies, repeats,
 * custom fields, automations, templates, lead follow-up tasks, task cards in chat, a private channel,
 * reactions, pins, notifications, a (switched-off) IP rule, an incoming webhook, an API key and a sample GST invoice.
 * Phase 6: pending + expired invites, a deactivated member and some audit entries (Settings → Members / Audit log).
 *
 * Everything demo is recognisable so `seed --remove-demo` can delete it:
 *   people @connect.test · leads with external id "seed-…" · names ending in "(demo)" · org "org_demo".
 */
import { and, eq, inArray, like, or, sql } from "drizzle-orm";
import { audit, schema, withOrg, type Db } from "./index";
import { createChannel, ensureDefaultChannels, newChatEffects, openDirect, postCard, sendMessage, setPinned, toggleReaction } from "./chat/index";
import { addComment, checklistOp, createTask, newTaskEffects, setBlockedBy, setStatus, syncLeadFollowUpTask, taskKey, taskPrefix } from "./tasks/index";
import { postBotMessage } from "./chat/index";
import { createApiKey, newWebhookToken } from "./integrations/index";
import { billingMonth, issueInvoice, previousMonth } from "./billing/index";

const H = 3600_000;
const D = 24 * H;
export const DEMO_MARK = "(demo)";

type Ids = Record<string, string>;

/** Phase 6 people admin: invites (pending, expired), a deactivated member, audit entries. Safe to run again. */
export async function seedDemoPeople(db: Db, orgId: string, ids: Ids) {
  const admin = ids.priya!;
  const now = Date.now();
  const invites = [
    { id: "demo_invite_pending_sneha", email: "sneha@connect.test", role: "member", name: "Sneha Patel", expiresAt: new Date(now + 5 * D) },
    { id: "demo_invite_pending_vikram", email: "vikram@connect.test", role: "guest", name: "Vikram Rao", expiresAt: new Date(now + 6 * D) },
    { id: "demo_invite_expired_meera", email: "meera@connect.test", role: "manager", name: "Meera Joshi", expiresAt: new Date(now - 2 * D) },
  ];
  for (const i of invites)
    await db.insert(schema.invitations).values({ ...i, organizationId: orgId, status: "pending", inviterId: admin, lastSentAt: new Date(i.expiresAt.getTime() - 7 * D), sendCount: 1 }).onConflictDoNothing();

  // A former contractor whose access was switched off (shows as "Deactivated" in Members)
  const oldId = "seed_old_contractor";
  await db.insert(schema.users).values({ id: oldId, name: "Old Contractor", email: "old.contractor@connect.test", emailVerified: true }).onConflictDoNothing();
  await db
    .insert(schema.members)
    .values({ id: "seed_member_old_contractor", organizationId: orgId, userId: oldId, role: "member", createdAt: new Date(now - 60 * D), deactivatedAt: new Date(now - 3 * D), deactivatedBy: admin, lastActiveAt: new Date(now - 12 * D) })
    .onConflictDoNothing();
  // Last-active times so the Members list has something to show
  for (const [k, mins] of [["priya", 2], ["ravi", 40], ["ananya", 60 * 26], ["karan", 60 * 24 * 9]] as const)
    if (ids[k]) await db.update(schema.members).set({ lastActiveAt: new Date(now - mins * 60_000) }).where(and(eq(schema.members.organizationId, orgId), eq(schema.members.userId, ids[k]!)));

  const has = await db.query.auditLog.findFirst({ where: and(eq(schema.auditLog.organizationId, orgId), eq(schema.auditLog.action, "member.deactivated"), eq(schema.auditLog.targetId, oldId)) });
  if (!has) {
    const ip = "103.21.58.12";
    await audit(db, { organizationId: orgId, actorUserId: admin, action: "invite.created", targetType: "invite", targetId: invites[0]!.id, ipAddress: ip, data: { email: invites[0]!.email, role: "member" } });
    await audit(db, { organizationId: orgId, actorUserId: admin, action: "invite.created", targetType: "invite", targetId: invites[1]!.id, ipAddress: ip, data: { email: invites[1]!.email, role: "guest" } });
    if (ids.ravi) await audit(db, { organizationId: orgId, actorUserId: admin, action: "member.role_changed", targetType: "user", targetId: ids.ravi, ipAddress: ip, data: { from: "member", to: "manager" } });
    await audit(db, { organizationId: orgId, actorUserId: admin, action: "member.deactivated", targetType: "user", targetId: oldId, ipAddress: ip });
  }
}

export async function seedDemoWork(db: Db, orgId: string, ids: Ids, ownerId: string | null) {
  await seedDemoPeople(db, orgId, ids);
  // People's time zones: night-shift sales on US Eastern, everyone else IST
  for (const [k, tz] of [["ananya", "America/New_York"], ["karan", "America/Chicago"], ["ravi", "Asia/Kolkata"], ["priya", "Asia/Kolkata"]] as const)
    await db.insert(schema.userPrefs).values({ userId: ids[k]!, timezone: tz }).onConflictDoNothing();

  const done = await withOrg(orgId, (tx) => tx.query.projects.findFirst({ where: and(eq(schema.projects.organizationId, orgId), eq(schema.projects.name, `Daily operations ${DEMO_MARK}`)) }));
  if (done) {
    await seedDemoHome(db, orgId, ids);
    return console.log("[seed] demo work: already there");
  }

  const me = ownerId ?? ids.priya!;
  const A = (k: string) => ({ id: ids[k] ?? me, label: k });
  const fx = newTaskEffects();
  const cfx = newChatEffects();

  await withOrg(orgId, async (tx) => {
    for (const k of ["priya", "ravi", "ananya", "karan"]) await ensureDefaultChannels(tx, orgId, ids[k]!);
    if (ownerId) await ensureDefaultChannels(tx, orgId, ownerId);
    // ---- org structure ----
    const [noida] = await tx.insert(schema.locations).values({ organizationId: orgId, name: `Noida office ${DEMO_MARK}`, timezone: "Asia/Kolkata" }).returning();
    const [remote] = await tx.insert(schema.locations).values({ organizationId: orgId, name: `Remote ${DEMO_MARK}`, timezone: "America/New_York" }).returning();
    const [night] = await tx.insert(schema.teams).values({ organizationId: orgId, name: `Sales – Night shift ${DEMO_MARK}`, description: "US leads, 8 PM–6 AM IST", locationId: noida!.id }).returning();
    const [ops] = await tx.insert(schema.teams).values({ organizationId: orgId, name: `Operations ${DEMO_MARK}`, locationId: noida!.id }).returning();
    await tx.insert(schema.teamMembers).values([
      { organizationId: orgId, teamId: night!.id, userId: ids.ravi!, role: "manager" },
      { organizationId: orgId, teamId: night!.id, userId: ids.ananya!, role: "member" },
      { organizationId: orgId, teamId: night!.id, userId: ids.karan!, role: "member" },
      { organizationId: orgId, teamId: ops!.id, userId: ids.priya!, role: "manager" },
      { organizationId: orgId, teamId: ops!.id, userId: ids.karan!, role: "member" },
    ]);
    for (const [k, loc, title] of [["ravi", noida, "Sales manager"], ["ananya", remote, "Sales executive"], ["karan", noida, "Sales executive"], ["priya", noida, "Operations head"]] as const)
      await tx.insert(schema.memberProfiles).values({ organizationId: orgId, userId: ids[k]!, locationId: loc!.id, title }).onConflictDoNothing();
    // An example IP rule, switched OFF so nobody is locked out
    await tx.insert(schema.ipRules).values({ organizationId: orgId, kind: "allow", cidr: "203.0.113.0/24", label: `Office Wi-Fi example ${DEMO_MARK}`, locationId: noida!.id, enabled: false, createdBy: me });

    // ---- channels ----
    const sales = await tx.query.conversations.findFirst({ where: and(eq(schema.conversations.organizationId, orgId), eq(schema.conversations.name, "sales")) });
    const mgr = await createChannel(tx, cfx, { organizationId: orgId, createdBy: ids.priya!, creatorRole: "admin", name: "managers-demo", kind: "private", topic: `Managers only ${DEMO_MARK}`, memberIds: [ids.ravi!, me] });

    // ---- projects ----
    const proj = async (name: string, v: { visibility: "org" | "team" | "private"; teamId?: string; color: string; channelId?: string | null; fields?: (typeof schema.projects.$inferInsert)["fields"]; members: string[] }) => {
      const [p] = await tx.insert(schema.projects).values({ organizationId: orgId, name: `${name} ${DEMO_MARK}`, description: `Demo project — ${v.visibility === "private" ? "private, members only" : v.visibility === "team" ? "visible to its team" : "everyone can see it"}`, color: v.color, visibility: v.visibility, teamId: v.teamId ?? null, channelId: v.channelId ?? null, fields: v.fields ?? [], createdBy: me }).returning();
      await tx.insert(schema.projectMembers).values(v.members.map((u, i) => ({ organizationId: orgId, projectId: p!.id, userId: u, role: i === 0 ? "admin" : "member" }))).onConflictDoNothing();
      return p!;
    };
    const daily = await proj("Daily operations", { visibility: "org", color: "#5B4FE9", channelId: sales?.id, members: [me, ids.priya!] });
    const nightP = await proj("Night sales", {
      visibility: "team", teamId: night!.id, color: "#0E64AD", members: [ids.ravi!],
      fields: [{ id: "site", name: "Website", type: "select", options: ["JG", "TF", "UET"] }, { id: "value", name: "Order value ($)", type: "number" }],
    });
    const hiring = await proj("Hiring", { visibility: "private", color: "#C42B2B", members: [me, ids.priya!] });

    // ---- tasks in every state ----
    const now = Date.now();
    const T = async (who: string, input: Parameters<typeof createTask>[4]) => createTask(tx, fx, orgId, A(who), input);
    const overdue = await T("priya", { title: "Renew courier contract with BlueDart", projectId: daily.id, assigneeIds: [ids.priya!], dueAt: new Date(now - 2 * D), priority: "high", labels: ["vendor"] });
    await T("priya", { title: "Reconcile yesterday's payments", projectId: daily.id, assigneeIds: [me], dueAt: new Date(now + 2 * H), priority: "medium", labels: ["billing"], checklist: ["Stripe", "PayPal", "Bank transfer"] });
    const recurring = await T("priya", { title: "Check unreplied leads before shift ends", projectId: daily.id, assigneeIds: [ids.ravi!], dueAt: new Date(now + 6 * H), recurrence: { freq: "weekdays" }, labels: ["leads"] });
    void recurring;
    await T("ravi", { title: "Update price sheet for transmissions", projectId: daily.id, assigneeIds: [ids.karan!], dueAt: new Date(now + 3 * D), dueAllDay: true, priority: "low", labels: ["pricing"] });
    await T("karan", { title: "Order new headsets for the sales desk", projectId: daily.id, assigneeIds: [], labels: ["office"] }); // no date, unassigned

    // review → in review (waiting for Priya)
    const rev = await T("ravi", { title: "Write the refund policy page", projectId: daily.id, assigneeIds: [ids.ananya!], reviewerId: ids.priya!, requiresReview: true, dueAt: new Date(now + D), priority: "medium" });
    await setStatus(tx, fx, (await tx.query.tasks.findFirst({ where: eq(schema.tasks.id, rev.id) }))!, "done", A("ananya"));
    // review → sent back with a reason
    const back = await T("ravi", { title: "Draft the warranty email template", projectId: daily.id, assigneeIds: [ids.karan!], reviewerId: ids.priya!, requiresReview: true, dueAt: new Date(now + 2 * D) });
    let b = (await tx.query.tasks.findFirst({ where: eq(schema.tasks.id, back.id) }))!;
    b = await setStatus(tx, fx, b, "done", A("karan"));
    await setStatus(tx, fx, b, "in_progress", A("priya"), { reason: "Please add the 6-month warranty wording." });

    // dependencies: B is blocked by A
    const a1 = await T("priya", { title: "Get GST invoice format approved", projectId: daily.id, assigneeIds: [me], dueAt: new Date(now + D) });
    const b1 = await T("priya", { title: "Send GST invoices to dealers", projectId: daily.id, assigneeIds: [ids.priya!], dueAt: new Date(now + 2 * D) });
    await setBlockedBy(tx, fx, (await tx.query.tasks.findFirst({ where: eq(schema.tasks.id, b1.id) }))!, A("priya"), a1.id, true);

    // subtasks + checklist + comments
    const parent = await T("ravi", { title: "Launch weekend promo on all 3 sites", projectId: daily.id, assigneeIds: [ids.ravi!], dueAt: new Date(now + 4 * D), priority: "high", labels: ["marketing"] });
    for (const [t, who] of [["Banner for Junkyard Gold", "karan"], ["Banner for Tagore Fusion", "ananya"], ["Email to past customers", "ravi"]] as const)
      await T("ravi", { title: t, projectId: daily.id, parentId: parent.id, assigneeIds: [ids[who]!] });
    const p = (await tx.query.tasks.findFirst({ where: eq(schema.tasks.id, parent.id) }))!;
    await checklistOp(tx, fx, p, A("ravi"), { add: "Pick discount %" });
    await checklistOp(tx, fx, p, A("ravi"), { add: "Check stock" });
    await addComment(tx, fx, p, A("priya"), `Let's keep it to 10% <@${ids.ravi}> — margins are thin this month.`);
    await addComment(tx, fx, p, A("ravi"), "Agreed, 10% it is.");

    // done tasks (for "Completed" and the dashboard)
    for (const [t, days] of [["Set up JD Connect for the sales team", 1], ["Move #general from Cliq", 3]] as const) {
      const d = await T("priya", { title: t, projectId: daily.id, assigneeIds: [ids.priya!], dueAt: new Date(now - days * D) });
      await setStatus(tx, fx, (await tx.query.tasks.findFirst({ where: eq(schema.tasks.id, d.id) }))!, "done", A("priya"), { isAdmin: true });
    }

    // team project with custom fields, statuses spread for the board
    const board: [string, string, "todo" | "in_progress" | "blocked" | "done", string, number][] = [
      ["Call back Mike Turner (F-150 engine)", "ananya", "todo", "UET", 2800],
      ["Ship Silverado transmission to Atlanta", "karan", "in_progress", "UET", 1900],
      ["Waiting for photos of the Accord engine bay", "ananya", "blocked", "JG", 0],
      ["Camry engine — payment received", "karan", "done", "TF", 1450],
    ];
    for (const [t, who, st, site, value] of board) {
      const row = await T("ravi", { title: t, projectId: nightP.id, assigneeIds: [ids[who]!], dueAt: new Date(now + (st === "done" ? -1 : 1) * D), customValues: { site, value } });
      if (st !== "todo") await setStatus(tx, fx, (await tx.query.tasks.findFirst({ where: eq(schema.tasks.id, row.id) }))!, st, A(who), { isAdmin: false });
    }
    // overdue on the team board (dashboard "overdue by person")
    await T("ravi", { title: "Send tracking number to Linda Brooks", projectId: nightP.id, assigneeIds: [ids.ananya!], dueAt: new Date(now - 30 * H), priority: "urgent", dueTz: "America/New_York", customValues: { site: "UET" } });

    // private project
    await T("priya", { title: "Shortlist candidates for night-shift sales", projectId: hiring.id, assigneeIds: [ids.priya!], dueAt: new Date(now + 5 * D) });

    // task created from a chat message + task card in #sales
    if (sales) {
      const msg = await sendMessage(tx, cfx, { conversationId: sales.id, authorId: ids.ravi!, body: "Can someone confirm the core charge for the Silverado transmission?" });
      const fromMsg = await T("karan", { title: "Confirm Silverado core charge", projectId: nightP.id, assigneeIds: [ids.karan!], dueAt: new Date(now + 5 * H), sourceMessageId: msg.id, sourceConversationId: sales.id });
      const prefix = await taskPrefix(tx, orgId);
      const card = await postCard(tx, cfx, sales.id, ids.karan!, { type: "task", taskId: fromMsg.id, key: taskKey(prefix, fromMsg.number) });
      await tx.update(schema.tasks).set({ cardMessageId: card.id }).where(eq(schema.tasks.id, fromMsg.id));
      await toggleReaction(tx, cfx, msg.id, ids.ananya!, "👍");
      await toggleReaction(tx, cfx, msg.id, ids.priya!, "👀");
      const pin = await sendMessage(tx, cfx, { conversationId: sales.id, authorId: ids.priya!, body: "📌 Reply to every timed lead within **15 minutes**. Log calls in the lead." });
      await setPinned(tx, cfx, pin.id, ids.priya!, true);
    }
    await sendMessage(tx, cfx, { conversationId: mgr.id, authorId: ids.priya!, body: `Weekly numbers are on the Manager dashboard now <@${ids.ravi}>.` });

    // ---- automations + templates ----
    await tx.insert(schema.taskAutomations).values([
      { organizationId: orgId, name: `Overdue → tell team managers ${DEMO_MARK}`, rule: { when: { type: "overdue" }, then: { type: "notify", to: "team_managers" } }, createdBy: me },
      { organizationId: orgId, projectId: nightP.id, name: `Blocked → urgent ${DEMO_MARK}`, rule: { when: { type: "status_changed", to: "blocked" }, then: { type: "set_priority", priority: "urgent" } }, createdBy: me },
    ]);
    await tx.insert(schema.taskTemplates).values([
      { organizationId: orgId, name: `New dealer onboarding ${DEMO_MARK}`, data: { title: "Onboard dealer: ", priority: "medium", requiresReview: true, checklist: ["Collect GST certificate", "Add to price list", "Welcome call"] }, createdBy: me },
      { organizationId: orgId, projectId: nightP.id, name: `Order shipped ${DEMO_MARK}`, data: { title: "Shipped: ", labels: ["shipping"], checklist: ["Tracking number to customer", "Update site dashboard"] }, createdBy: me },
    ]);

    // ---- lead follow-ups become tasks ----
    for (const [ext, hours] of [["seed-tf-1", 3], ["seed-uet-2", -5]] as const) {
      const lead = await tx.query.leads.findFirst({ where: eq(schema.leads.externalId, ext) });
      if (!lead) continue;
      await tx.update(schema.leads).set({ followUpAt: new Date(now + hours * H) }).where(eq(schema.leads.id, lead.id));
      await syncLeadFollowUpTask(tx, fx, lead.id, A("ravi"));
    }

    void overdue;
  });
  // A couple of unread notifications for the bell (no push is sent by the seed)
  await withOrg(orgId, (tx) =>
    tx.insert(schema.notifications).values([
      { organizationId: orgId, userId: me, kind: "task.assigned", title: "Priya assigned you a task", body: "Reconcile yesterday's payments", url: "/tasks", priority: "normal" },
      { organizationId: orgId, userId: ids.priya!, kind: "task.review", title: "Ananya sent a task for your review", body: "Write the refund policy page", url: "/tasks/review", priority: "high" },
    ]),
  );
  console.log(`[seed] demo work: 2 teams, 2 locations, 3 projects, ${fx.notifications.length} task notifications, automations, templates, follow-up tasks`);
  await seedDemoHome(db, orgId, ids);
}

/**
 * Phase 5 demo data so Home, Activity, Search and the Team dashboard have something to show:
 * unanswered mentions, a DM waiting for a reply, a followed thread with new replies, a guest channel for Neha,
 * a lead past the reply limit for Ravi, and Activity items of every kind (some read).
 */
export async function seedDemoHome(db: Db, orgId: string, ids: Ids) {
  const has = await withOrg(orgId, (tx) => tx.query.conversations.findFirst({ where: and(eq(schema.conversations.organizationId, orgId), eq(schema.conversations.name, "client-demo")) }));
  if (has) return console.log("[seed] demo home: already there");
  const cfx = newChatEffects();
  const now = Date.now();
  await withOrg(orgId, async (tx) => {
    const general = await tx.query.conversations.findFirst({ where: and(eq(schema.conversations.organizationId, orgId), eq(schema.conversations.name, "general")) });
    const sales = await tx.query.conversations.findFirst({ where: and(eq(schema.conversations.organizationId, orgId), eq(schema.conversations.name, "sales")) });
    if (sales) {
      await sendMessage(tx, cfx, { conversationId: sales.id, authorId: ids.ravi!, body: `<@${ids.priya}> can we move the GST note above the price on the quote email?` });
      await sendMessage(tx, cfx, { conversationId: sales.id, authorId: ids.ananya!, body: "Silverado transmission for Linda Brooks shipped — tracking number sent." });
      await sendMessage(tx, cfx, { conversationId: sales.id, authorId: ids.karan!, body: "Pricing question: do we still give 10% off on the Camry engine this weekend?" });
    }
    if (general) {
      const root = await sendMessage(tx, cfx, { conversationId: general.id, authorId: ids.priya!, body: "Proposal: Diwali offsite on 5 Dec at the Noida office. Thoughts?" });
      await sendMessage(tx, cfx, { conversationId: general.id, authorId: ids.ravi!, body: "Works for the night shift if we finish by 6 PM.", threadRootId: root.id });
      await sendMessage(tx, cfx, { conversationId: general.id, authorId: ids.ananya!, body: `I can book the caterer — <@${ids.priya}> what budget per person?`, threadRootId: root.id });
    }
    // A DM waiting for Priya, and one for Ravi
    const dk = await openDirect(tx, cfx, orgId, ids.karan!, [ids.priya!]);
    await sendMessage(tx, cfx, { conversationId: dk.id, authorId: ids.karan!, body: "Can we sync on the Q1 hiring plan for the night shift?" });
    const da = await openDirect(tx, cfx, orgId, ids.ananya!, [ids.ravi!]);
    await sendMessage(tx, cfx, { conversationId: da.id, authorId: ids.ananya!, body: "Linda Brooks wants a call back before 9 PM IST — can you take it?" });
    // A private channel shared with the guest (Neha), so guest views have data
    const client = await createChannel(tx, cfx, { organizationId: orgId, createdBy: ids.priya!, creatorRole: "admin", name: "client-demo", kind: "private", topic: `Shared with our guest ${DEMO_MARK}`, memberIds: [ids.ravi!, ids.neha!] });
    await sendMessage(tx, cfx, { conversationId: client.id, authorId: ids.priya!, body: `Welcome <@${ids.neha}> — the pricing sheet for December is coming this week.` });
    await sendMessage(tx, cfx, { conversationId: client.id, authorId: ids.ravi!, body: "Neha, please send the updated pricing list when you can." });
    // Ravi: a timed lead past the reply limit
    const lead = await tx.query.leads.findFirst({ where: eq(schema.leads.externalId, "seed-jg-1") });
    if (lead && !lead.firstReplyAt) await tx.update(schema.leads).set({ assignedTo: ids.ravi!, receivedAt: new Date(now - 17 * 60000), replyDueAt: new Date(now - 2 * 60000) }).where(eq(schema.leads.id, lead.id));
    // Activity of every kind (no pushes are sent by the seed)
    const N = (userId: string, kind: string, title: string, body: string, url: string, minsAgo: number, read = false, priority = "normal") => ({ organizationId: orgId, userId, kind, title, body, url, priority, createdAt: new Date(now - minsAgo * 60000), readAt: read ? new Date(now - (minsAgo - 5) * 60000) : null });
    const sUrl = sales ? `/chat/${sales.id}` : "/chat";
    const gUrl = general ? `/chat/${general.id}` : "/chat";
    await tx.insert(schema.notifications).values([
      N(ids.priya!, "chat.mention", "Ravi mentioned you in #sales", "@Priya can we move the GST note above the price on the quote email?", sUrl, 12),
      N(ids.priya!, "chat.thread", "Ananya replied in a thread in #general", "I can book the caterer — @Priya what budget per person?", gUrl, 8),
      N(ids.priya!, "chat.dm", "Karan Mehta", "Can we sync on the Q1 hiring plan for the night shift?", `/chat/${dk.id}`, 30),
      N(ids.priya!, "task.overdue", "Overdue: Renew courier contract with BlueDart", "Was due 2 days ago", "/tasks", 26 * 60, true),
      N(ids.priya!, "lead.missed", "LD lead past the 15-minute limit", "Sarah Collins · Transmission · 2015 Honda Accord", "/leads", 3 * 60, true, "high"),
      N(ids.ravi!, "lead.missed", "Lead past the 15-minute limit", "Sarah Collins · Transmission · 2015 Honda Accord", lead ? `/leads?id=${lead.id}` : "/leads", 2, false, "high"),
      N(ids.ravi!, "chat.dm", "Ananya Iyer", "Linda Brooks wants a call back before 9 PM IST — can you take it?", `/chat/${da.id}`, 20),
      N(ids.ravi!, "task.completed", "Karan completed a task", "Camry engine — payment received", "/tasks", 28 * 60, true),
      N(ids.neha!, "chat.mention", "Priya mentioned you in #client-demo", "Welcome @Neha — the pricing sheet for December is coming this week.", `/chat/${client.id}`, 15),
    ]);
  });
  console.log("[seed] demo home: mentions, a waiting DM, a followed thread, #client-demo with the guest, a late lead, activity");
}

/**
 * Phase 6 demo: an incoming webhook + a bot message and an API key in JD Fusion (exempt from billing), and in
 * "Demo Company" a paid plan with a billing entity in another state and a sample (test) GST invoice for last month.
 */
export async function seedDemoIntegrations(db: Db, orgId: string, demoOrgId: string, ids: Ids) {
  const has = await db.query.incomingWebhooks.findFirst({ where: and(eq(schema.incomingWebhooks.organizationId, orgId), eq(schema.incomingWebhooks.name, `Deploy alerts ${DEMO_MARK}`)) });
  if (has) return console.log("[seed] demo integrations: already there");
  const general = await db.query.conversations.findFirst({ where: and(eq(schema.conversations.organizationId, orgId), eq(schema.conversations.name, "general")) });
  if (general) {
    const [hook] = await db.insert(schema.incomingWebhooks).values({ organizationId: orgId, conversationId: general.id, name: `Deploy alerts ${DEMO_MARK}`, token: newWebhookToken(), createdBy: ids.priya! }).returning();
    await withOrg(orgId, (tx) => postBotMessage(tx, newChatEffects(), { conversationId: general.id, text: "Deploy #482 finished ✅ — junkyardgold.com is on the new checkout.", bot: { name: hook!.name, via: "webhook", id: hook!.id } }));
  }
  const { key } = await createApiKey(db, { organizationId: orgId, name: `ci-bot ${DEMO_MARK}`, scopes: ["messages:write", "channels:read", "tasks:write", "tasks:read"], createdBy: ids.priya! });
  console.log(`[seed] demo API key for JD Fusion (local only, shown once): ${key}`);

  // Demo Company: Business plan, buyer in Maharashtra (→ IGST), Priya active last month, one test invoice
  const last = previousMonth(billingMonth(new Date()));
  await db
    .insert(schema.orgBilling)
    .values({ organizationId: demoOrgId, plan: "business", legalName: `Demo Company Pvt Ltd ${DEMO_MARK}`, gstin: "27AAPFU0939F1ZV", stateCode: "27", address: "Andheri East, Mumbai 400069", billingEmail: "priya@connect.test" })
    .onConflictDoNothing();
  await db.insert(schema.memberActivity).values({ organizationId: demoOrgId, userId: ids.priya!, month: last }).onConflictDoNothing();
  const inv = await issueInvoice(db, demoOrgId, last, { test: true });
  console.log(`[seed] demo integrations: webhook → #general, API key, Demo Company on Business${inv ? `, invoice ${inv.number}` : ""}`);
}

/**
 * Chat extras for testing the Slack/Cliq gap features (docs/COMPARE_SLACK_CLIQ.md): a public channel Priya isn't in
 * (browse + join), a muted channel, a 4-person group DM, rich formatting (links, code, quotes), a longer thread and
 * people with different statuses. Safe to run again.
 */
export async function seedDemoChatExtras(db: Db, orgId: string, ids: Ids) {
  const exists = await db.query.conversations.findFirst({ where: and(eq(schema.conversations.organizationId, orgId), eq(schema.conversations.name, "parts-sourcing-demo")) });
  if (exists) return;
  await withOrg(orgId, async (tx) => {
    const fx = newChatEffects();
    for (const k of ["arjun", "fatima", "rohan"]) await ensureDefaultChannels(tx, orgId, ids[k]!);
    // Public channel Priya and Rohan are NOT in: shows up under Browse channels
    const parts = await createChannel(tx, fx, { organizationId: orgId, createdBy: ids.ravi!, creatorRole: "manager", name: "parts-sourcing-demo", kind: "channel", topic: `Finding engines and transmissions from yards ${DEMO_MARK}`, memberIds: [ids.fatima!, ids.arjun!, ids.karan!] });
    await sendMessage(tx, fx, { conversationId: parts.id, authorId: ids.fatima!, body: "Yard in Houston has two 6L80 transmissions — **$650 each**, 90-day warranty." });
    await sendMessage(tx, fx, { conversationId: parts.id, authorId: ids.arjun!, body: "Price list is here: https://junkyardgold.com/pricing — check the _core charge_ column." });
    // Public channel Priya is in but has muted
    const random = await createChannel(tx, fx, { organizationId: orgId, createdBy: ids.rohan!, creatorRole: "member", name: "random-demo", kind: "channel", topic: `Anything not about work ${DEMO_MARK}`, memberIds: [ids.priya!, ids.ananya!, ids.arjun!] });
    await sendMessage(tx, fx, { conversationId: random.id, authorId: ids.rohan!, body: "Chai break at 2 AM? ☕" });
    await sendMessage(tx, fx, { conversationId: random.id, authorId: ids.ananya!, body: "Always 😄" });
    await tx.update(schema.conversationMembers).set({ muted: true }).where(and(eq(schema.conversationMembers.conversationId, random.id), eq(schema.conversationMembers.userId, ids.priya!)));
    // Group DM of four
    const group = await openDirect(tx, fx, orgId, ids.priya!, [ids.ravi!, ids.karan!, ids.fatima!]);
    await sendMessage(tx, fx, { conversationId: group.id, authorId: ids.fatima!, body: "Shift handover: 3 leads waiting, 1 quote to send (Robert Hayes)." });
    await sendMessage(tx, fx, { conversationId: group.id, authorId: ids.karan!, body: "On it — I'll send the Hayes quote first." });
    // Rich formatting in #general
    const general = await tx.query.conversations.findFirst({ where: and(eq(schema.conversations.organizationId, orgId), eq(schema.conversations.name, "general")) });
    if (general) {
      await sendMessage(tx, fx, { conversationId: general.id, authorId: ids.ravi!, body: "New quote template is live: https://tagorefusion.com/quote — use it from tonight." });
      await sendMessage(tx, fx, { conversationId: general.id, authorId: ids.arjun!, body: "Tracking format for UPS is `1Z999AA10123456784`. Example reply:\n```\nHi Linda, your transmission shipped.\nTracking: 1Z999AA10123456784\n```" });
      await sendMessage(tx, fx, { conversationId: general.id, authorId: ids.fatima!, body: "Reminder: reply to every timed lead within **15 minutes**. This still applies on weekends ~except Sundays~ including Sundays. @here" });
      const root = await sendMessage(tx, fx, { conversationId: general.id, authorId: ids.karan!, body: "Who has the login for the Houston yard's parts portal?" });
      const replies: [string, string][] = [["fatima", "I do — sending it to you in a DM."], ["ravi", "Please put it in the password manager after."], ["karan", "Got it, thanks!"], ["rohan", "Can I get access too? I'm doing the stock check tomorrow."], ["fatima", "Yes, added you."]];
      for (const [k, body] of replies) await sendMessage(tx, fx, { conversationId: general.id, authorId: ids[k]!, body, threadRootId: root.id });
    }
    // Different statuses (Home, people lists, @mention picker)
    const st: [string, string, string | null, string | null][] = [["karan", "dnd", "On a call with a customer", "📞"], ["arjun", "away", null, null], ["fatima", "available", "Day shift · back 10 AM", "🌤️"]];
    for (const [k, status, statusText, statusEmoji] of st)
      await tx.insert(schema.memberStatus).values({ organizationId: orgId, userId: ids[k]!, status, statusText, statusEmoji }).onConflictDoUpdate({ target: [schema.memberStatus.organizationId, schema.memberStatus.userId], set: { status, statusText, statusEmoji } });
  });
  console.log("[seed] demo chat extras: #parts-sourcing-demo (browse/join), muted #random-demo, 4-person group DM, formatting, long thread, statuses");
}

/** Delete everything the demo seed made (people @connect.test, seed leads, "(demo)" items, org_demo). */
export async function removeDemo(db: Db, orgId: string) {
  const demoUsers = (await db.select({ id: schema.users.id }).from(schema.users).where(like(schema.users.email, "%@connect.test"))).map((u) => u.id);
  await withOrg(orgId, async (tx) => {
    const projs = (await tx.select({ id: schema.projects.id }).from(schema.projects).where(and(eq(schema.projects.organizationId, orgId), like(schema.projects.name, `%${DEMO_MARK}`)))).map((p) => p.id);
    const leads = (await tx.select({ id: schema.leads.id }).from(schema.leads).where(and(eq(schema.leads.organizationId, orgId), like(schema.leads.externalId, "seed-%")))).map((l) => l.id);
    const taskCond = or(projs.length ? inArray(schema.tasks.projectId, projs) : undefined, leads.length ? inArray(schema.tasks.leadId, leads) : undefined, demoUsers.length ? inArray(schema.tasks.creatorId, demoUsers) : undefined);
    if (taskCond) await tx.delete(schema.tasks).where(and(eq(schema.tasks.organizationId, orgId), taskCond));
    if (projs.length) await tx.delete(schema.projects).where(inArray(schema.projects.id, projs));
    await tx.delete(schema.taskAutomations).where(and(eq(schema.taskAutomations.organizationId, orgId), like(schema.taskAutomations.name, `%${DEMO_MARK}`)));
    await tx.delete(schema.taskTemplates).where(and(eq(schema.taskTemplates.organizationId, orgId), like(schema.taskTemplates.name, `%${DEMO_MARK}`)));
    await tx.delete(schema.ipRules).where(and(eq(schema.ipRules.organizationId, orgId), like(schema.ipRules.label, `%${DEMO_MARK}`)));
    await tx.delete(schema.incomingWebhooks).where(and(eq(schema.incomingWebhooks.organizationId, orgId), like(schema.incomingWebhooks.name, `%${DEMO_MARK}`)));
    await tx.delete(schema.apiKeys).where(and(eq(schema.apiKeys.organizationId, orgId), like(schema.apiKeys.name, `%${DEMO_MARK}`)));
    await tx.delete(schema.messages).where(and(eq(schema.messages.organizationId, orgId), sql`${schema.messages.data}->'bot'->>'name' like ${`%${DEMO_MARK}`}`));
    await tx.delete(schema.teams).where(and(eq(schema.teams.organizationId, orgId), like(schema.teams.name, `%${DEMO_MARK}`)));
    await tx.delete(schema.locations).where(and(eq(schema.locations.organizationId, orgId), like(schema.locations.name, `%${DEMO_MARK}`)));
    if (leads.length) await tx.delete(schema.leads).where(inArray(schema.leads.id, leads));
    await tx.delete(schema.conversations).where(and(eq(schema.conversations.organizationId, orgId), inArray(schema.conversations.name, ["managers-demo", "client-demo", "parts-sourcing-demo", "random-demo"])));
    if (demoUsers.length) {
      await tx.delete(schema.messages).where(and(eq(schema.messages.organizationId, orgId), inArray(schema.messages.authorId, demoUsers)));
      await tx.delete(schema.conversations).where(and(eq(schema.conversations.organizationId, orgId), inArray(schema.conversations.kind, ["dm", "group"]), sql`not exists (select 1 from conversation_members m where m.conversation_id = ${schema.conversations.id} and m.user_id not in (${sql.join(demoUsers.map((u) => sql`${u}`), sql`, `)}))`));
    }
  });
  await db.delete(schema.invitations).where(and(eq(schema.invitations.organizationId, orgId), like(schema.invitations.email, "%@connect.test")));
  if (demoUsers.length) await db.delete(schema.users).where(inArray(schema.users.id, demoUsers)); // memberships etc. cascade
  await db.delete(schema.organizations).where(eq(schema.organizations.id, "org_demo"));
  console.log(`[seed] removed demo data (${demoUsers.length} test people)`);
}
