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
import { getDb, schema } from "./index";
import type { Role } from "./roles";

const db = getDb();
const demo = process.argv.includes("--demo") || process.env.SEED_DEMO === "true";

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
  await db.insert(schema.organizationDomains).values({ domain: JD.domain, organizationId: JD.id, defaultRole: "member" }).onConflictDoNothing();
  await setFeatureIfMissing(JD.id, "leads", true); // Leads: JD Fusion only
  await setFeatureIfMissing(JD.id, "tasks", true);
  await setFeatureIfMissing(JD.id, "calls", false);

  const ownerEmail = process.env.SEED_OWNER_EMAIL?.trim();
  if (ownerEmail) {
    const id = await upsertUser(ownerEmail, process.env.SEED_OWNER_NAME ?? "Amit Srivastav");
    await ensureMember(JD.id, id, "owner", { upgrade: true });
    console.log(`[seed] owner of ${JD.name}: ${ownerEmail}`);
  } else {
    console.log("[seed] SEED_OWNER_EMAIL not set — no owner created (staff still auto-join as members)");
  }
  console.log(`[seed] base: ${JD.name} (${JD.domain}) ready`);
}

const STAFF: { key: string; name: string; role: Role; sales?: boolean }[] = [
  { key: "priya", name: "Priya Sharma", role: "admin" },
  { key: "ravi", name: "Ravi Kumar", role: "manager" },
  { key: "ananya", name: "Ananya Iyer", role: "member", sales: true },
  { key: "karan", name: "Karan Mehta", role: "member", sales: true },
  { key: "neha", name: "Neha Gupta", role: "guest" },
];

const LEADS = [
  { source: "junkyardgold.com", name: "Michael Turner", email: "m.turner@example.com", phone: "+1 904 555 0142", message: "Need a used 5.3L engine for a 2012 Silverado. Price shipped to 32207?", status: "new", hoursAgo: 0.2 },
  { source: "junkyardgold.com", name: "Sarah Collins", email: "sarahc@example.com", phone: "+1 312 555 0187", message: "Do you buy junk cars? 2006 Camry, doesn't start.", status: "contacted", hoursAgo: 3 },
  { source: "tagorefusion.com", name: "David Nguyen", email: "dnguyen@example.com", phone: "+1 713 555 0119", message: "Looking for a transmission for 2015 Honda Accord 2.4.", status: "qualified", hoursAgo: 6 },
  { source: "usedenginetransmission.com", name: "Jennifer Lopez", email: "jlo.parts@example.com", phone: "+1 602 555 0175", message: "Quote for 4L60E rebuilt with warranty?", status: "new", hoursAgo: 0.05 },
  { source: "usedenginetransmission.com", name: "Robert King", email: "rking@example.com", phone: "+1 404 555 0133", message: "2010 F-150 5.4 engine, low miles if possible.", status: "won", hoursAgo: 26 },
  { source: "tagorefusion.com", name: "Emily Davis", email: "emily.d@example.com", phone: "+1 615 555 0161", message: "Is the 2018 Altima engine still available?", status: "lost", hoursAgo: 50 },
] as const;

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

  const sales = STAFF.filter((s) => s.sales).map((s) => ids[s.key]!);
  let i = 0;
  for (const l of LEADS) {
    const receivedAt = new Date(Date.now() - l.hoursAgo * 3600_000);
    await db
      .insert(schema.leads)
      .values({
        organizationId: JD.id,
        source: l.source,
        externalId: `seed-${i + 1}`,
        name: l.name,
        email: l.email,
        phone: l.phone,
        message: l.message,
        status: l.status,
        assignedTo: sales[i % sales.length],
        receivedAt,
        firstReplyAt: l.status === "new" ? null : new Date(receivedAt.getTime() + 8 * 60_000),
      })
      .onConflictDoNothing();
    i++;
  }
  console.log(`[seed] demo: ${STAFF.length} test staff (@connect.test), org "${DEMO_ORG.name}", ${LEADS.length} sample leads`);
}

await base();
if (demo) await demoData();
process.exit(0);
