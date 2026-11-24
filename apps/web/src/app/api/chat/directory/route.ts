import { headers } from "next/headers";
import { withOrg } from "@connect/db";
import { auth } from "@/lib/auth";
import { orgDirectory, statusesOf } from "@/lib/chat";

export const dynamic = "force-dynamic";

export async function GET() {
  const s = await auth.api.getSession({ headers: await headers() });
  const orgId = s?.session.activeOrganizationId;
  if (!s || !orgId) return Response.json({ error: "unauthorized" }, { status: 401 });
  const data = await withOrg(orgId, async (tx) => ({ people: await orgDirectory(tx, orgId), statuses: await statusesOf(tx, orgId) }));
  return Response.json(data);
}
