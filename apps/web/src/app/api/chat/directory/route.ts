import { apiAuth } from "@/lib/access";
import { headers } from "next/headers";
import { withOrg } from "@connect/db";
import { auth } from "@/lib/auth";
import { orgDirectory, statusesOf } from "@/lib/chat";
import { blockedIdsOf, mentionableTeams } from "@connect/db/chat";
import { isRestrictedMember } from "@connect/db/people";

export const dynamic = "force-dynamic";

export async function GET() {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const { s, orgId } = a;
  // Guests and clients (R2-6) get only the people they share a conversation with, and no @team list
  const data = await withOrg(orgId, async (tx) => {
    const restricted = await isRestrictedMember(tx, orgId, s.user.id);
    return { people: await orgDirectory(tx, orgId, s.user.id, a.role), statuses: await statusesOf(tx, orgId, s.user.id), blocked: await blockedIdsOf(tx, orgId, s.user.id), teams: restricted ? [] : await mentionableTeams(tx, orgId) };
  });
  return Response.json(data);
}
