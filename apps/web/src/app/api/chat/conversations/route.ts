import { apiAuth } from "@/lib/access";
import { headers } from "next/headers";
import { withOrg } from "@connect/db";
import { ensureDefaultChannels, listMyConversations, listSections } from "@connect/db/chat";
import { listPins } from "@connect/db/pins";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const { s, orgId } = a;
  const { conversations, pinned, sections } = await withOrg(orgId, async (tx) => {
    await ensureDefaultChannels(tx, orgId, s.user.id);
    return { conversations: await listMyConversations(tx, orgId, s.user.id), pinned: await listPins(tx, orgId, s.user.id, "conversation"), sections: await listSections(tx, orgId, s.user.id) };
  });
  // pinned: conversation ids pinned to the top of the list (saved to the account; same on web and phone)
  // sections: my own sidebar sections (each conversation row has section_id)
  return Response.json({ conversations, pinned, sections });
}
