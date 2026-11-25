import { apiAuth } from "@/lib/access";
import { withOrg } from "@connect/db";
import { ChatError, listMessageEdits } from "@connect/db/chat";

export const dynamic = "force-dynamic";

/** Edit history of a message: { versions: [{ body, at, current, original }] }, newest first. Conversation members only. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const { id } = await ctx.params;
  try {
    return Response.json(await withOrg(a.orgId, (tx) => listMessageEdits(tx, id, a.s.user.id)));
  } catch (err) {
    if (err instanceof ChatError) return Response.json({ error: err.message }, { status: err.status });
    throw err;
  }
}
