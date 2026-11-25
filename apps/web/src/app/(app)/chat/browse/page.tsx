import Link from "next/link";
import { withOrg } from "@connect/db";
import { listPublicChannels } from "@connect/db/chat";
import { NewConversationButton } from "@/components/chat/new-conversation-button";
import { card } from "@/components/ui";
import { requireOrg } from "@/lib/session";
import { getT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

export default async function BrowseChannels() {
  const { org, user } = await requireOrg();
  const rows = await withOrg(org.id, (tx) => listPublicChannels(tx, org.id, user.id));
  const t = await getT();
  return (
    <div className="h-full overflow-y-auto p-4 sm:p-6">
      <h1 className="mb-1 text-[20px] font-bold">{t("chat.pages.browseChannels")}</h1>
      <p className="mb-4 text-[13px] text-text2">{t("chat.pages.browseBody", { org: org.name })}</p>
      <ul className={`${card} divide-y divide-border`}>
        {rows.map((c) => (
          <li key={c.id}>
            <Link href={`/chat/${c.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-hover">
              <span className="text-muted">#</span>
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{c.name}</div>
                {c.topic && <div className="truncate text-[13px] text-text2">{c.topic}</div>}
              </div>
              <span className="text-[12px] whitespace-nowrap text-muted">{t("chat.pages.members", { count: c.members })}</span>
              {c.joined && <span className="rounded-full bg-success-tint px-2 py-0.5 text-[12px] font-semibold whitespace-nowrap text-success">{t("chat.pages.joined")}</span>}
            </Link>
          </li>
        ))}
        {!rows.length && (
          <li className="flex flex-col items-center gap-3 p-8 text-center">
            <span className="text-[14px] text-text2">{t("chat.pages.noPublic")}</span>
            <NewConversationButton mode="channel" />
          </li>
        )}
      </ul>
    </div>
  );
}
