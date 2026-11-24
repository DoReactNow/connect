import { headers } from "next/headers";
import { withOrg } from "@connect/db";
import { searchFiles, searchMessages } from "@connect/db/chat";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const s = await auth.api.getSession({ headers: await headers() });
  const orgId = s?.session.activeOrganizationId;
  if (!s || !orgId) return Response.json({ error: "unauthorized" }, { status: 401 });
  const p = new URL(req.url).searchParams;
  const date = (k: string) => {
    const v = p.get(k);
    const d = v ? new Date(v) : null;
    return d && !Number.isNaN(d.getTime()) ? d : undefined;
  };
  const q = (p.get("q") ?? "").slice(0, 200);
  const result = await withOrg(orgId, async (tx) => ({
    messages: await searchMessages(tx, orgId, s.user.id, {
      text: q,
      fromUserId: p.get("from") || undefined,
      conversationId: p.get("in") || undefined,
      hasFile: p.get("has") === "file",
      mentionsMe: p.get("mentions") === "me",
      after: date("after"),
      before: date("before"),
    }),
    files: p.get("from") || p.get("mentions") ? [] : (await searchFiles(tx, orgId, s.user.id, q, p.get("in") || undefined)).map((r) => ({ ...r.a, convName: r.convName, convKind: r.convKind })),
  }));
  return Response.json(result);
}
