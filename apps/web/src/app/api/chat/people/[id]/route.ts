import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { schema, withOrg } from "@connect/db";
import { isRestrictedMember, officeProfileFor, visiblePeopleFor } from "@connect/db/people";
import { apiAuth } from "@/lib/access";

export const dynamic = "force-dynamic";

/**
 * Person profile for the chat right panel (design Main board → Profile): job title, teams, location, local time
 * zone and the channels you both belong to. Only fields that exist are returned — the panel hides the rest.
 * Open tasks come from /api/tasks (same visibility rules as everywhere else).
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const { id } = await ctx.params;
  const me = a.s.user.id;
  // Settings → Profile → "View as others see it": your own profile with a colleague's (non-admin) privacy applied
  const preview = id === me && new URL(req.url).searchParams.get("preview") === "1";
  const data = await withOrg(a.orgId, async (tx) => {
    const member = await tx.query.members.findFirst({ where: and(eq(schema.members.organizationId, a.orgId), eq(schema.members.userId, id)) });
    if (!member) return null;
    // Guests and clients only see people they share a conversation with
    if (id !== me && (await isRestrictedMember(tx, a.orgId, me)) && !(await visiblePeopleFor(tx, a.orgId, me)).has(id)) return null;
    const office = await officeProfileFor(tx, a.orgId, id, preview ? { userId: "", role: "member" } : { userId: me, role: a.role });
    const [profile, prefs, teams] = await Promise.all([
      tx.query.memberProfiles.findFirst({ where: and(eq(schema.memberProfiles.organizationId, a.orgId), eq(schema.memberProfiles.userId, id)) }),
      tx.query.userPrefs.findFirst({ where: eq(schema.userPrefs.userId, id), columns: { timezone: true } }),
      tx
        .select({ name: schema.teams.name })
        .from(schema.teamMembers)
        .innerJoin(schema.teams, eq(schema.teams.id, schema.teamMembers.teamId))
        .where(and(eq(schema.teamMembers.organizationId, a.orgId), eq(schema.teamMembers.userId, id))),
    ]);
    const location = profile?.locationId ? await tx.query.locations.findFirst({ where: eq(schema.locations.id, profile.locationId) }) : null;
    // Channels you are both in (not DMs or groups)
    const shared = await tx
      .select({ id: schema.conversations.id, name: schema.conversations.name, kind: schema.conversations.kind })
      .from(schema.conversations)
      .where(
        and(
          eq(schema.conversations.organizationId, a.orgId),
          inArray(schema.conversations.kind, ["channel", "private"]),
          isNull(schema.conversations.archivedAt),
          sql`exists (select 1 from conversation_members x where x.conversation_id = ${schema.conversations.id} and x.user_id = ${me})`,
          sql`exists (select 1 from conversation_members y where y.conversation_id = ${schema.conversations.id} and y.user_id = ${id})`,
        ),
      )
      .orderBy(schema.conversations.name)
      .limit(12);
    return {
      role: member.role,
      deactivated: Boolean(member.deactivatedAt),
      title: profile?.title ?? null,
      teams: teams.map((t) => t.name),
      location: location?.name ?? null,
      timezone: prefs?.timezone ?? location?.timezone ?? null,
      // Office profile (respects each person's privacy choices)
      department: office.department,
      pronouns: office.pronouns,
      about: office.about,
      image: office.image,
      email: office.email,
      workPhone: office.workPhone,
      mobilePhone: office.mobilePhone,
      birthday: office.birthday,
      sharedChannels: id === me ? [] : shared,
    };
  });
  return data ? Response.json(data) : Response.json({ error: "not found" }, { status: 404 });
}
