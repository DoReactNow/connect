import { apiAuth } from "@/lib/access";
import { withOrg } from "@connect/db";
import { readableConversation } from "@connect/db/chat";
import { roomToken } from "@/lib/chat";

export const dynamic = "force-dynamic";

/** ?c=<id> → { token } for one conversation; ?cs=<id>,<id>… → { tokens: { id: token } } (chat list "typing…", max 10). */
export async function GET(req: Request) {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const { s, orgId } = a;
  const p = new URL(req.url).searchParams;
  const many = p.get("cs");
  if (many !== null) {
    const ids = [...new Set(many.split(","))].filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 10);
    const ok = await withOrg(orgId, async (tx) => (await Promise.all(ids.map(async (id) => ((await readableConversation(tx, id, s.user.id)) ? id : null)))).filter((x): x is string => Boolean(x)));
    return Response.json({ tokens: Object.fromEntries(await Promise.all(ok.map(async (id) => [id, await roomToken(s.user.id, id)] as const))) });
  }
  const id = p.get("c") ?? "";
  const ok = await withOrg(orgId, (tx) => readableConversation(tx, id, s.user.id));
  if (!ok) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json({ token: await roomToken(s.user.id, id) });
}
