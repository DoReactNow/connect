import { apiAuth } from "@/lib/access";
import { withOrg } from "@connect/db";
import { listSaved } from "@connect/db/chat";
import { listPins } from "@connect/db/pins";

export const dynamic = "force-dynamic";

/** Saved for later (web Saved page + phone Saved screen): newest first, with the conversation each is in. */
export async function GET() {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const { s, orgId } = a;
  const data = await withOrg(orgId, async (tx) => {
    const ids = await listPins(tx, orgId, s.user.id, "message");
    return { ids, items: await listSaved(tx, orgId, s.user.id, ids) };
  });
  return Response.json(data);
}
