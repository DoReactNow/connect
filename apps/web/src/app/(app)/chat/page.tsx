import { withOrg } from "@connect/db";
import { listMyConversations } from "@connect/db/chat";
import { requireOrg } from "@/lib/session";
import { OpenFirst } from "./open-first";

export const dynamic = "force-dynamic";

/** Wide screens open the most recent conversation; phones show the list. */
export default async function ChatIndex() {
  const { org, user } = await requireOrg();
  const list = await withOrg(org.id, (tx) => listMyConversations(tx, org.id, user.id));
  return (
    <div className="flex h-full items-center justify-center p-6 text-center text-[14px] text-muted">
      {list[0] ? <OpenFirst id={list[0].id} /> : "No conversations yet — start one with “✎ New”."}
    </div>
  );
}
