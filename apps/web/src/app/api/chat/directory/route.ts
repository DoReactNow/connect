import { apiAuth } from "@/lib/access";
import { headers } from "next/headers";
import { withOrg } from "@connect/db";
import { auth } from "@/lib/auth";
import { orgDirectory, statusesOf } from "@/lib/chat";
import { mentionableTeams } from "@connect/db/chat";

export const dynamic = "force-dynamic";

export async function GET() {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const { s, orgId } = a;
  const data = await withOrg(orgId, async (tx) => ({ people: await orgDirectory(tx, orgId), statuses: await statusesOf(tx, orgId), teams: await mentionableTeams(tx, orgId) }));
  return Response.json(data);
}
