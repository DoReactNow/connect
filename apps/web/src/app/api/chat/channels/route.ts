import { apiAuth } from "@/lib/access";
import { withOrg } from "@connect/db";
import { listPublicChannels } from "@connect/db/chat";

export const dynamic = "force-dynamic";

/** Phone → Browse channels: every public channel, member count, and whether I've joined. */
export async function GET() {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const { s, orgId } = a;
  const channels = await withOrg(orgId, (tx) => listPublicChannels(tx, orgId, s.user.id));
  return Response.json({ channels });
}
