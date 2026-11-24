import { asc, eq } from "drizzle-orm";
import { isAdminRole, schema, withOrg } from "@connect/db";
import { redirect } from "next/navigation";
import { requireOrg } from "@/lib/session";
import { teamsAndPeople } from "@/lib/tasks";
import { TeamsAdmin } from "./teams-admin";

export default async function TeamsSettings() {
  const { org, role } = await requireOrg();
  if (!isAdminRole(role)) redirect("/settings/profile");
  const data = await withOrg(org.id, async (tx) => {
    const { people, teams } = await teamsAndPeople(tx, org.id);
    const [locations, members, profiles] = await Promise.all([
      tx.select().from(schema.locations).where(eq(schema.locations.organizationId, org.id)).orderBy(asc(schema.locations.name)),
      tx.select().from(schema.teamMembers).where(eq(schema.teamMembers.organizationId, org.id)),
      tx.select().from(schema.memberProfiles).where(eq(schema.memberProfiles.organizationId, org.id)),
    ]);
    return {
      people: people.map((p) => ({ id: p.id, name: p.name, role: p.role })),
      locations: locations.map((l) => ({ id: l.id, name: l.name, timezone: l.timezone })),
      teams: teams.map((t) => ({ id: t.id, name: t.name, description: t.description, locationId: t.locationId, members: members.filter((m) => m.teamId === t.id).map((m) => ({ userId: m.userId, role: m.role as "member" | "manager" })) })),
      profiles: Object.fromEntries(profiles.map((p) => [p.userId, { locationId: p.locationId, title: p.title }])),
    };
  });
  return <TeamsAdmin {...data} />;
}
