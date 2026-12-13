import { and, eq } from "drizzle-orm";
import { getDb, isFeatureOn, schema, withOrg } from "@connect/db";
import { apiAuth } from "@/lib/access";
import { statusesOf } from "@/lib/chat";
import { userTimezone } from "@/lib/tasks";
import { myStatus, permissionsOf } from "@connect/db/people";
import { leadScopeOf } from "@connect/db/leads";
import { blockedIdsOf } from "@connect/db/chat";

export const dynamic = "force-dynamic";

/** Everything the phone app's "You" tab and start-up need in one call. */
export async function GET() {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const db = getDb();
  const uid = a.s.user.id;
  const orgs = await db
    .select({ id: schema.organizations.id, name: schema.organizations.name, role: schema.members.role })
    .from(schema.members)
    .innerJoin(schema.organizations, eq(schema.organizations.id, schema.members.organizationId))
    .where(eq(schema.members.userId, uid));
  const data = await withOrg(a.orgId, async (tx) => {
    const [settings, prefs, status, tz, statuses] = await Promise.all([
      tx.query.orgSettings.findFirst({ where: eq(schema.orgSettings.organizationId, a.orgId) }),
      tx.query.notificationPrefs.findFirst({ where: and(eq(schema.notificationPrefs.organizationId, a.orgId), eq(schema.notificationPrefs.userId, uid)) }),
      myStatus(tx, a.orgId, uid),
      userTimezone(tx, uid),
      statusesOf(tx, a.orgId, uid),
    ]);
    const office = await tx.query.memberProfiles.findFirst({ where: and(eq(schema.memberProfiles.organizationId, a.orgId), eq(schema.memberProfiles.userId, uid)), columns: { title: true, department: true } });
    return { settings, prefs, status, tz, statuses, office, blocked: await blockedIdsOf(tx, a.orgId, uid) };
  });
  const p = data.prefs;
  const up = await db.query.userPrefs.findFirst({ where: eq(schema.userPrefs.userId, uid), columns: { theme: true, clock: true, weekStart: true, density: true, textSize: true, accent: true, language: true } });
  return Response.json({
    user: { id: uid, name: a.s.user.name, email: a.s.user.email, image: a.s.user.image ?? null, title: data.office?.title ?? null, department: data.office?.department ?? null },
    org: orgs.find((o) => o.id === a.orgId) ?? { id: a.orgId, name: "", role: a.role },
    orgs,
    role: a.role,
    timezone: data.tz,
    theme: up?.theme ?? "system",
    // Settings → Appearance → Clock and Week starts on (additive)
    clock: up?.clock === "24h" ? "24h" : "12h",
    weekStart: up?.weekStart === "sun" ? "sun" : "mon",
    // Settings → Appearance (R2-10, additive): the phone applies text size as a font scale and the accent colour
    density: up?.density ?? "comfortable",
    textSize: up?.textSize ?? "default",
    accent: up?.accent ?? "indigo",
    language: up?.language ?? "en", // R2-11
    // Everyone's own status (Away / Do not disturb) for the presence dots; live online/offline comes from realtime.
    // Invisible people are masked as "available" for everyone but themselves (their dot shows Offline from realtime).
    statuses: Object.fromEntries(Object.entries(data.statuses).map(([id, s]) => [id, s.status])),
    // Additive: who is out of office → "28 Nov" (DM header badge, profile, @mention suggestions)
    ooo: Object.fromEntries(Object.entries(data.statuses).filter(([, s]) => s.oooLabel).map(([id, s]) => [id, s.oooLabel])),
    // expiresAt (additive): when the custom status text clears — the phone's "Pause notifications" uses it too.
    // Effective status: an expired one is back to Available. ooo* (additive): my out of office, if it's running.
    status: { status: data.status.status, text: data.status.text, emoji: data.status.emoji, expiresAt: data.status.expiresAt, oooUntil: data.status.oooUntil, oooLabel: data.status.oooLabel, oooMessage: data.status.oooMessage },
    // Settings → Roles (2026-12-09, additive): what this person may do — the phone shows or hides screens by it
    permissions: [...(await permissionsOf(db, a.orgId, a.s.user.id))],
    features: { leads: a.role !== "guest" && (await isFeatureOn(db, a.orgId, "leads")) && (await leadScopeOf(db, a.orgId, a.s.user.id)).level !== "none" },
    blocked: data.blocked, // people I blocked (2026-12-13, additive): their messages are hidden on the phone
    appLock: data.settings?.appLock ?? "allowed",
    alerts: {
      // Phone switches = "on this phone": the type is on and not switched off for mobile (Settings → Notifications grid)
      dms: (p?.dms ?? true) && !(p?.mobileOff ?? []).includes("dms"),
      mentions: (p?.mentions ?? true) && !(p?.mobileOff ?? []).includes("mentions"),
      threadReplies: (p?.threadReplies ?? true) && !(p?.mobileOff ?? []).includes("threadReplies"),
      allChannelMessages: (p?.allChannelMessages ?? false) && !(p?.mobileOff ?? []).includes("allChannelMessages"),
      keywords: p?.keywords ?? [], emailMissed: p?.emailMissed ?? false, dndEnabled: p?.dndEnabled ?? false, dndStart: p?.dndStart ?? "22:00", dndEnd: p?.dndEnd ?? "08:00", dndDays: p?.dndDays ?? [1, 2, 3, 4, 5, 6, 7],
      taskAssigned: p?.taskAssigned ?? true, taskDueSoon: p?.taskDueSoon ?? true, taskOverdue: p?.taskOverdue ?? true, taskComments: p?.taskComments ?? true, taskReview: p?.taskReview ?? true, reactions: p?.reactions ?? true,
    },
  });
}
