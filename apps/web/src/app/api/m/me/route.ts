import { and, eq } from "drizzle-orm";
import { getDb, isFeatureOn, schema, withOrg } from "@connect/db";
import { apiAuth } from "@/lib/access";
import { statusesOf } from "@/lib/chat";
import { userTimezone } from "@/lib/tasks";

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
      tx.query.memberStatus.findFirst({ where: and(eq(schema.memberStatus.organizationId, a.orgId), eq(schema.memberStatus.userId, uid)) }),
      userTimezone(tx, uid),
      statusesOf(tx, a.orgId),
    ]);
    return { settings, prefs, status, tz, statuses };
  });
  const p = data.prefs;
  const up = await db.query.userPrefs.findFirst({ where: eq(schema.userPrefs.userId, uid), columns: { theme: true, clock: true, weekStart: true } });
  return Response.json({
    user: { id: uid, name: a.s.user.name, email: a.s.user.email },
    org: orgs.find((o) => o.id === a.orgId) ?? { id: a.orgId, name: "", role: a.role },
    orgs,
    role: a.role,
    timezone: data.tz,
    theme: up?.theme ?? "system",
    // Settings → Appearance → Clock and Week starts on (additive)
    clock: up?.clock === "24h" ? "24h" : "12h",
    weekStart: up?.weekStart === "sun" ? "sun" : "mon",
    // Everyone's own status (Away / Do not disturb) for the presence dots; live online/offline comes from realtime.
    statuses: Object.fromEntries(Object.entries(data.statuses).map(([id, s]) => [id, s.status])),
    // expiresAt (additive): when the custom status text clears — the phone's "Pause notifications" uses it too.
    status: { status: data.status?.status ?? "available", text: data.status?.statusText ?? null, emoji: data.status?.statusEmoji ?? null, expiresAt: data.status?.statusExpiresAt?.toISOString() ?? null },
    features: { leads: a.role !== "guest" && (await isFeatureOn(db, a.orgId, "leads")) },
    appLock: data.settings?.appLock ?? "allowed",
    alerts: {
      dms: p?.dms ?? true, mentions: p?.mentions ?? true, threadReplies: p?.threadReplies ?? true, allChannelMessages: p?.allChannelMessages ?? false,
      keywords: p?.keywords ?? [], emailMissed: p?.emailMissed ?? false, dndEnabled: p?.dndEnabled ?? false, dndStart: p?.dndStart ?? "22:00", dndEnd: p?.dndEnd ?? "08:00", dndDays: p?.dndDays ?? [1, 2, 3, 4, 5, 6, 7],
      taskAssigned: p?.taskAssigned ?? true, taskDueSoon: p?.taskDueSoon ?? true, taskOverdue: p?.taskOverdue ?? true, taskComments: p?.taskComments ?? true, taskReview: p?.taskReview ?? true, reactions: p?.reactions ?? true,
    },
  });
}
