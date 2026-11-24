import { headers } from "next/headers";
import { withOrg } from "@connect/db";
import { readableConversation } from "@connect/db/chat";
import { auth } from "@/lib/auth";
import { roomToken } from "@/lib/chat";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const s = await auth.api.getSession({ headers: await headers() });
  const orgId = s?.session.activeOrganizationId;
  if (!s || !orgId) return Response.json({ error: "unauthorized" }, { status: 401 });
  const id = new URL(req.url).searchParams.get("c") ?? "";
  const ok = await withOrg(orgId, (tx) => readableConversation(tx, id, s.user.id));
  if (!ok) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json({ token: await roomToken(s.user.id, id) });
}
