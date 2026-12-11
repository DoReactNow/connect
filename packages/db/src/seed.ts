/**
 * Seed data. Safe to run many times (it never duplicates or overwrites real data).
 *
 *   Base (always):  JD Fusion org · staff domain jdfusion.in · feature switches · owner (SEED_OWNER_EMAIL)
 *   Demo (--demo or SEED_DEMO=true, never in production): test staff, a second org, sample leads
 *
 * Test staff use @connect.test addresses — that domain can never receive real email, so in development
 * the sign-in code is printed in the terminal instead.
 */
import { and, eq } from "drizzle-orm";
import { closeDb, getDb, schema } from "./index";
import { addEvent, handleSiteEvent, newSecret } from "./leads/index";
import { createChannel, newChatEffects, openDirect, sendMessage, ensureDefaultChannels } from "./chat/index";
import { withOrg } from "./index";
import type { Role } from "./roles";
import { removeDemo, seedDemoChatExtras, seedDemoIntegrations, seedDemoWork } from "./seed-demo";

const db = getDb();
const demo = process.argv.includes("--demo") || process.env.SEED_DEMO === "true";

const JD_EXTRA_DOMAINS = ["tagoreautoparts.com"];
const JD = { id: "org_jdfusion", name: "JD Fusion", slug: "jdfusion", domain: process.env.JDFUSION_STAFF_DOMAIN ?? "jdfusion.in" };
const DEMO_ORG = { id: "org_demo", name: "Demo Company", slug: "demo" };

async function upsertUser(email: string, name: string, id?: string): Promise<string> {
  const e = email.trim().toLowerCase();
  const found = await db.query.users.findFirst({ where: eq(schema.users.email, e) });
  if (found) return found.id;
  const newId = id ?? crypto.randomUUID();
  await db.insert(schema.users).values({ id: newId, email: e, name, emailVerified: false }).onConflictDoNothing();
  return newId;
}

async function ensureMember(organizationId: string, userId: string, role: Role, { upgrade = false } = {}) {
  const m = await db.query.members.findFirst({ where: and(eq(schema.members.organizationId, organizationId), eq(schema.members.userId, userId)) });
  if (!m) {
    await db.insert(schema.members).values({ id: crypto.randomUUID(), organizationId, userId, role });
  } else if (upgrade && m.role !== role) {
    await db.update(schema.members).set({ role }).where(eq(schema.members.id, m.id));
  }
}

async function setFeatureIfMissing(organizationId: string, feature: string, enabled: boolean) {
  await db.insert(schema.orgFeatures).values({ organizationId, feature, enabled }).onConflictDoNothing();
}

async function base() {
  await db.insert(schema.organizations).values({ id: JD.id, name: JD.name, slug: JD.slug }).onConflictDoNothing();
  // Company email domains: everyone with these addresses joins JD Fusion as a Member (Tagore Auto Parts staff, Amit 2026-11-26)
  for (const domain of [JD.domain, ...JD_EXTRA_DOMAINS]) await db.insert(schema.organizationDomains).values({ domain, organizationId: JD.id, defaultRole: "member" }).onConflictDoNothing();
  await setFeatureIfMissing(JD.id, "leads", true); // Leads: JD Fusion only
  await setFeatureIfMissing(JD.id, "tasks", true);
  await setFeatureIfMissing(JD.id, "calls", false);
  // Customer #1 is never billed or limited (Phase 6 billing)
  await db.insert(schema.orgBilling).values({ organizationId: JD.id, exempt: true, legalName: "JD Fusion" }).onConflictDoUpdate({ target: schema.orgBilling.organizationId, set: { exempt: true } });

  const ownerEmail = process.env.SEED_OWNER_EMAIL?.trim();
  if (ownerEmail) {
    const id = await upsertUser(ownerEmail, process.env.SEED_OWNER_NAME ?? "Amit Srivastav");
    await ensureMember(JD.id, id, "owner", { upgrade: true });
    console.log(`[seed] owner of ${JD.name}: ${ownerEmail}`);
  } else {
    console.log("[seed] SEED_OWNER_EMAIL not set — no owner created (staff still auto-join as members)");
  }
  await db.insert(schema.leadSettings).values({ organizationId: JD.id }).onConflictDoNothing(); // 8 PM–6 AM IST Mon–Sat, 15 min
  await db.insert(schema.orgSettings).values({ organizationId: JD.id, taskPrefix: "JD" }).onConflictDoNothing(); // tasks JD-1, JD-2…

  // The websites. Secrets: LEAD_SECRET_<KEY> from the environment wins (set in GitHub), else generated once.
  for (const s of SOURCES) {
    const envSecret = process.env[`LEAD_SECRET_${s.key.toUpperCase()}`]?.trim();
    const existing = await db.query.leadSources.findFirst({ where: eq(schema.leadSources.id, s.id) });
    if (!existing) {
      await db.insert(schema.leadSources).values({ id: s.id, organizationId: JD.id, name: s.name, short: s.short, domain: s.domain, secret: envSecret || newSecret(), syncUrl: s.syncUrl });
    } else if (envSecret && envSecret !== existing.secret) {
      await db.update(schema.leadSources).set({ secret: envSecret }).where(eq(schema.leadSources.id, s.id));
    }
  }
  console.log(`[seed] base: ${JD.name} (${JD.domain}) ready, ${SOURCES.length} lead sources`);

  // Default chat channels: everyone in JD Fusion is in #general and #sales.
  const owner = await db.query.members.findFirst({ where: and(eq(schema.members.organizationId, JD.id), eq(schema.members.role, "owner")) });
  if (owner) {
    for (const ch of [
      { name: "general", topic: "Company-wide announcements and chat" },
      { name: "sales", topic: "Night shift sales · leads from Junkyard Gold, Tagore Fusion and UET" },
    ]) {
      const exists = await db.query.conversations.findFirst({ where: and(eq(schema.conversations.organizationId, JD.id), eq(schema.conversations.name, ch.name)) });
      if (!exists) await withOrg(JD.id, (tx) => createChannel(tx, newChatEffects(), { organizationId: JD.id, createdBy: owner.userId, creatorRole: "owner", name: ch.name, kind: "channel", topic: ch.topic, isDefault: true }));
    }
    const everyone = await db.select({ userId: schema.members.userId }).from(schema.members).where(eq(schema.members.organizationId, JD.id));
    for (const m of everyone) await withOrg(JD.id, (tx) => ensureDefaultChannels(tx, JD.id, m.userId));
    console.log("[seed] chat: #general and #sales are default channels");
  }
}

const SOURCES = [
  { id: "src_junkyardgold", key: "junkyardgold", name: "Junkyard Gold", short: "JG", domain: "junkyardgold.com", syncUrl: "https://junkyardgold.com/api/connect/sync" },
  { id: "src_tagorefusion", key: "tagorefusion", name: "Tagore Fusion", short: "TF", domain: "tagorefusion.com", syncUrl: "https://www.tagorefusion.com/api/connect/sync" },
  { id: "src_usedenginetransmission", key: "usedenginetransmission", name: "Used Engine Transmission", short: "UE", domain: "usedenginetransmission.com", syncUrl: "https://www.usedenginetransmission.com/api/connect/sync" },
  { id: "src_junkyardusedparts", key: "junkyardusedparts", name: "Junkyard Used Parts", short: "JU", domain: "junkyardusedparts.com", syncUrl: "https://junkyardusedparts.com/api/connect/sync" },
] as const;

const STAFF: { key: string; name: string; role: Role; sales?: boolean }[] = [
  { key: "priya", name: "Priya Sharma", role: "admin" },
  { key: "ravi", name: "Ravi Kumar", role: "manager" },
  { key: "ananya", name: "Ananya Iyer", role: "member", sales: true },
  { key: "karan", name: "Karan Mehta", role: "member", sales: true },
  { key: "neha", name: "Neha Gupta", role: "guest" },
  // Extra test people (2026-11-25) for the Slack/Cliq gap work: browse/join, group DMs, statuses, @groups.
  { key: "arjun", name: "Arjun Nair", role: "member", sales: true },
  { key: "fatima", name: "Fatima Sheikh", role: "manager" },
  { key: "rohan", name: "Rohan Das", role: "member" },
];

const LEADS: { src: string; id: string; kind: string; name: string; phone: string; zip?: string; part: string; vehicle: string; msg: string; minsAgo: number; status?: string; reply?: { by: string; after: number }; assign?: string; note?: string }[] = [
  { src: "src_usedenginetransmission", id: "seed-uet-1", kind: "quote", name: "Mike Turner", phone: "+12145550142", zip: "75201", part: "Engine", vehicle: "2012 Ford F-150 5.0L V8", msg: "Need a low-mileage engine, shipped to Dallas.", minsAgo: 3 },
  { src: "src_junkyardgold", id: "seed-jg-1", kind: "quote", name: "Sarah Collins", phone: "+16145550187", zip: "43215", part: "Transmission", vehicle: "2015 Honda Accord 2.4L automatic", msg: "Need it delivered to Columbus, OH. Car is at a shop, can they install?", minsAgo: 9, assign: "ravi" },
  { src: "src_tagorefusion", id: "seed-tf-1", kind: "quote", name: "James Ortiz", phone: "+13055550119", zip: "33101", part: "Engine", vehicle: "2010 Toyota Camry 2.5L", msg: "Price for a used engine with warranty?", minsAgo: 28, status: "quoted", reply: { by: "Karan Mehta", after: 4 }, assign: "karan", note: "Quoted $1,450 shipped, 6-month warranty." },
  { src: "src_usedenginetransmission", id: "seed-uet-2", kind: "order_request", name: "Linda Brooks", phone: "+14045550133", zip: "30303", part: "Transmission", vehicle: "2017 Chevy Silverado 6L80", msg: "Ready to order if you have one in stock.", minsAgo: 45, status: "contacted", reply: { by: "Ananya Iyer", after: 2 }, assign: "ananya" },
  { src: "src_junkyardgold", id: "seed-jg-2", kind: "quote", name: "Robert Hayes", phone: "+16025550175", zip: "85001", part: "Engine", vehicle: "2008 Dodge Ram 1500 5.7L HEMI", msg: "", minsAgo: 52, assign: "karan" },
  { src: "src_tagorefusion", id: "seed-tf-2", kind: "abandoned_checkout", name: "Emily Ward", phone: "+19195550161", zip: "27601", part: "Engine", vehicle: "2014 Nissan Altima 2.5L", msg: "", minsAgo: 80 },
  { src: "src_usedenginetransmission", id: "seed-uet-3", kind: "checkout", name: "Daniel Price", phone: "+13105550190", zip: "90001", part: "Transmission", vehicle: "2011 BMW 328i automatic", msg: "", minsAgo: 140, status: "won", reply: { by: "Karan Mehta", after: 3 }, assign: "karan" },
];

async function demoData() {
  if (process.env.NODE_ENV === "production") {
    console.log("[seed] demo data skipped in production");
    return;
  }
  await db.insert(schema.organizations).values({ id: DEMO_ORG.id, name: DEMO_ORG.name, slug: DEMO_ORG.slug }).onConflictDoNothing();

  const ids: Record<string, string> = {};
  for (const s of STAFF) {
    ids[s.key] = await upsertUser(`${s.key}@connect.test`, s.name, `seed_${s.key}`);
    await ensureMember(JD.id, ids[s.key]!, s.role);
  }
  // Priya is in two orgs so the org switcher has something to switch to.
  await ensureMember(DEMO_ORG.id, ids.priya!, "owner");
  const ownerEmail = process.env.SEED_OWNER_EMAIL?.trim().toLowerCase();
  if (ownerEmail) {
    const owner = await db.query.users.findFirst({ where: eq(schema.users.email, ownerEmail) });
    if (owner) await ensureMember(DEMO_ORG.id, owner.id, "admin");
  }

  for (const L of LEADS) {
    const source = await db.query.leadSources.findFirst({ where: eq(schema.leadSources.id, L.src) });
    if (!source) continue;
    const exists = await db.query.leads.findFirst({ where: and(eq(schema.leads.sourceId, L.src), eq(schema.leads.externalId, L.id)) });
    if (exists) continue;
    const at = new Date(Date.now() - L.minsAgo * 60000);
    await handleSiteEvent(db, source, { event: "lead.created", occurredAt: at.toISOString(), lead: { id: L.id, ref: L.id.toUpperCase(), kind: L.kind, status: "new", name: L.name, phone: L.phone, zip: L.zip, partType: L.part, vehicle: L.vehicle, message: L.msg, createdAt: at.toISOString() } }, at);
    const lead = (await db.query.leads.findFirst({ where: and(eq(schema.leads.sourceId, L.src), eq(schema.leads.externalId, L.id)) }))!;
    if (L.assign) await db.update(schema.leads).set({ assignedTo: ids[L.assign]!, assignedAt: at }).where(eq(schema.leads.id, lead.id));
    if (L.reply) {
      const r = new Date(at.getTime() + L.reply.after * 60000);
      await handleSiteEvent(db, source, { event: "lead.replied", occurredAt: r.toISOString(), lead: { id: L.id }, reply: { at: r.toISOString(), by: L.reply.by, channel: "sms" } }, r);
    }
    if (L.status) await handleSiteEvent(db, source, { event: "lead.updated", occurredAt: at.toISOString(), lead: { id: L.id, status: L.status } }, at);
    if (L.note) await addEvent(db, lead, "note", { actorUserId: ids[L.assign!], actorLabel: STAFF.find((x) => x.key === L.assign)?.name, data: { text: L.note } });
  }
  // Demo chat (local only)
  const general = await db.query.conversations.findFirst({ where: and(eq(schema.conversations.organizationId, JD.id), eq(schema.conversations.name, "general")) });
  const hasDemoChat = general && (await withOrg(JD.id, (tx) => tx.query.messages.findFirst({ where: and(eq(schema.messages.conversationId, general.id), eq(schema.messages.authorId, ids.priya!)) })));
  if (general && !hasDemoChat) {
    await withOrg(JD.id, async (tx) => {
      await ensureDefaultChannels(tx, JD.id, ids.priya!);
      await ensureDefaultChannels(tx, JD.id, ids.ravi!);
      await ensureDefaultChannels(tx, JD.id, ids.ananya!);
      const fx = newChatEffects();
      await sendMessage(tx, fx, { conversationId: general.id, authorId: ids.priya!, body: "Welcome to JD Connect, everyone 👋 This replaces Cliq from next week." });
      const m = await sendMessage(tx, fx, { conversationId: general.id, authorId: ids.ravi!, body: "Night shift starts 8 PM IST. **Leads** are in the Leads tab now." });
      await sendMessage(tx, fx, { conversationId: general.id, authorId: ids.ananya!, body: "Got it, thanks!", threadRootId: m.id });
      const dm = await openDirect(tx, fx, JD.id, ids.priya!, [ids.ravi!]);
      await sendMessage(tx, fx, { conversationId: dm.id, authorId: ids.priya!, body: "Can you take the UET follow-ups tonight?" });
    });
  }
  await seedDemoWork(db, JD.id, ids, ownerEmail ? ((await db.query.users.findFirst({ where: eq(schema.users.email, ownerEmail) }))?.id ?? null) : null);
  await seedDemoIntegrations(db, JD.id, DEMO_ORG.id, ids);
  await seedDemoChatExtras(db, JD.id, ids);
  // Demo only: no pushes for seeded notifications
  await db.delete(schema.notifications).where(eq(schema.notifications.kind, "lead.new"));
  console.log(`[seed] demo: ${STAFF.length} test staff (@connect.test), org "${DEMO_ORG.name}", ${LEADS.length} sample leads (3 sites)`);
}

if (process.argv.includes("--remove-demo")) {
  if (process.env.NODE_ENV === "production" && process.env.CONFIRM_REMOVE_DEMO !== "yes") throw new Error("Set CONFIRM_REMOVE_DEMO=yes to remove demo data in production");
  await removeDemo(db, JD.id);
  await closeDb();
  process.exit(0);
}
await base();
if (demo) await demoData();
await closeDb();
process.exit(0);
