/**
 * "App Review" organisation for Apple / Google reviewers (decided 2026-11-25): a separate organisation with made-up
 * people, chats, tasks and leads, plus one reviewer login. Reviewers never see JD Fusion. Safe to run again.
 * Run it with apps/web/scripts/review-account.ts (that script hashes the password you choose).
 *
 * The demo lead source has NO sync address and a placeholder domain, so nothing is ever sent to a real website.
 */
import { and, eq } from "drizzle-orm";
import { schema, withOrg, type Db } from "./index";
import { createChannel, ensureDefaultChannels, newChatEffects, openDirect, sendMessage, toggleReaction } from "./chat/index";
import { createTask, newTaskEffects } from "./tasks/index";
import { handleSiteEvent } from "./leads/index";

export const REVIEW_ORG = { id: "org_app_review", name: "App Review", slug: "app-review" };
const SOURCE = { id: "src_app_review_demo", name: "Demo Parts Store", short: "DP", domain: "example.com" };
const PEOPLE = [
  { id: "review_sam", name: "Sam Rivera", email: "sam.rivera@review.invalid", role: "manager" },
  { id: "review_ana", name: "Ana Costa", email: "ana.costa@review.invalid", role: "member" },
  { id: "review_lee", name: "Lee Chen", email: "lee.chen@review.invalid", role: "member" },
] as const;

export async function seedReviewOrg(db: Db, reviewer: { email: string; name: string; passwordHash: string }) {
  const email = reviewer.email.trim().toLowerCase();
  await db.insert(schema.organizations).values(REVIEW_ORG).onConflictDoNothing();
  for (const [feature, on] of [["leads", true], ["tasks", true], ["calls", false]] as const)
    await db.insert(schema.orgFeatures).values({ organizationId: REVIEW_ORG.id, feature, enabled: on }).onConflictDoNothing();
  await db.insert(schema.orgBilling).values({ organizationId: REVIEW_ORG.id, exempt: true, legalName: "App Review (not a customer)" }).onConflictDoNothing();
  await db.insert(schema.orgSettings).values({ organizationId: REVIEW_ORG.id, taskPrefix: "AR" }).onConflictDoNothing();
  await db.insert(schema.leadSettings).values({ organizationId: REVIEW_ORG.id }).onConflictDoNothing();

  // Reviewer: email + password sign-in, owner of this organisation only
  let user = await db.query.users.findFirst({ where: eq(schema.users.email, email) });
  if (!user) [user] = await db.insert(schema.users).values({ id: "review_reviewer", name: reviewer.name, email, emailVerified: true }).returning();
  const cred = await db.query.accounts.findFirst({ where: and(eq(schema.accounts.userId, user!.id), eq(schema.accounts.providerId, "credential")) });
  if (cred) await db.update(schema.accounts).set({ password: reviewer.passwordHash, updatedAt: new Date() }).where(eq(schema.accounts.id, cred.id));
  else await db.insert(schema.accounts).values({ id: `cred_${user!.id}`, accountId: user!.id, providerId: "credential", userId: user!.id, password: reviewer.passwordHash });
  await db.insert(schema.members).values({ id: `mem_review_${user!.id}`, organizationId: REVIEW_ORG.id, userId: user!.id, role: "owner" }).onConflictDoNothing();

  // Made-up colleagues (".invalid" addresses can never receive email)
  for (const p of PEOPLE) {
    await db.insert(schema.users).values({ id: p.id, name: p.name, email: p.email, emailVerified: true }).onConflictDoNothing();
    await db.insert(schema.members).values({ id: `mem_${p.id}`, organizationId: REVIEW_ORG.id, userId: p.id, role: p.role }).onConflictDoNothing();
  }
  const me = user!.id;
  const [sam, ana, lee] = PEOPLE.map((p) => p.id);

  // Leads source with no sync address (nothing leaves Connect)
  await db.insert(schema.leadSources).values({ id: SOURCE.id, organizationId: REVIEW_ORG.id, name: SOURCE.name, short: SOURCE.short, domain: SOURCE.domain, secret: `review-${Date.now()}`, syncUrl: null }).onConflictDoNothing();

  const already = await db.query.conversations.findFirst({ where: and(eq(schema.conversations.organizationId, REVIEW_ORG.id), eq(schema.conversations.name, "general")) });
  if (!already) {
    await withOrg(REVIEW_ORG.id, async (tx) => {
      const fx = newChatEffects();
      const general = await createChannel(tx, fx, { organizationId: REVIEW_ORG.id, createdBy: me, creatorRole: "owner", name: "general", kind: "channel", topic: "Company-wide announcements", isDefault: true });
      const sales = await createChannel(tx, fx, { organizationId: REVIEW_ORG.id, createdBy: me, creatorRole: "owner", name: "sales", kind: "channel", topic: "New enquiries and quotes", isDefault: true });
      for (const id of [me, sam!, ana!, lee!]) await ensureDefaultChannels(tx, REVIEW_ORG.id, id);
      await sendMessage(tx, fx, { conversationId: general.id, authorId: sam!, body: "Welcome to JD Connect 👋 Chat, tasks and leads are all here." });
      const m = await sendMessage(tx, fx, { conversationId: general.id, authorId: ana!, body: "Team lunch on **Friday at 1 PM** — reply here if you're in." });
      await sendMessage(tx, fx, { conversationId: general.id, authorId: lee!, body: "I'm in!", threadRootId: m.id });
      await toggleReaction(tx, fx, m.id, sam!, "🎉");
      await sendMessage(tx, fx, { conversationId: sales.id, authorId: sam!, body: `<@${me}> the new quote template is ready: https://example.com/quote` });
      const dm = await openDirect(tx, fx, REVIEW_ORG.id, me, [ana!]);
      await sendMessage(tx, fx, { conversationId: dm.id, authorId: ana!, body: "Can you check the quote for order 1042 when you have a minute?" });
      const tfx = newTaskEffects();
      const now = Date.now();
      await createTask(tx, tfx, REVIEW_ORG.id, { id: me, label: reviewer.name }, { title: "Send the quote for order 1042", assigneeIds: [me], dueAt: new Date(now + 3 * 3600_000), priority: "high", checklist: ["Check stock", "Add shipping", "Email the customer"] });
      await createTask(tx, tfx, REVIEW_ORG.id, { id: sam!, label: "Sam Rivera" }, { title: "Update the price list", assigneeIds: [ana!], dueAt: new Date(now + 26 * 3600_000) });
      await createTask(tx, tfx, REVIEW_ORG.id, { id: me, label: reviewer.name }, { title: "Plan next week's shifts", assigneeIds: [me], dueAt: new Date(now + 50 * 3600_000), priority: "low" });
    });
    const source = (await db.query.leadSources.findFirst({ where: eq(schema.leadSources.id, SOURCE.id) }))!;
    const leads = [
      { id: "review-1", name: "Jordan Miles", phone: "+15555550101", part: "Engine", vehicle: "2014 Honda Civic 1.8L", msg: "Looking for a low-mileage engine with warranty.", mins: 4 },
      { id: "review-2", name: "Taylor Brooks", phone: "+15555550102", part: "Transmission", vehicle: "2016 Toyota Camry automatic", msg: "Can you ship to Austin, TX?", mins: 35 },
    ];
    for (const L of leads) {
      const at = new Date(Date.now() - L.mins * 60000);
      await handleSiteEvent(db, source, { event: "lead.created", occurredAt: at.toISOString(), lead: { id: L.id, ref: L.id.toUpperCase(), kind: "quote", status: "new", name: L.name, phone: L.phone, zip: "78701", partType: L.part, vehicle: L.vehicle, message: L.msg, createdAt: at.toISOString() } }, at);
    }
    // Seeded alerts aren't pushed to anyone
    await db.delete(schema.notifications).where(and(eq(schema.notifications.organizationId, REVIEW_ORG.id), eq(schema.notifications.kind, "lead.new")));
  }
  return { userId: me, orgId: REVIEW_ORG.id };
}
