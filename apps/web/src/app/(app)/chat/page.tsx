import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { withOrg } from "@connect/db";
import { listMyConversations } from "@connect/db/chat";
import { Icon } from "@/components/icons";
import { NewConversationButton } from "@/components/chat/new-conversation-button";
import { btn } from "@/components/ui";
import { requireOrg } from "@/lib/session";
import { OpenFirst } from "./open-first";
import { getT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

/**
 * Wide screens open the most recent conversation straight away (server redirect — no "Pick a conversation" flash);
 * phones show the chat list (the sidebar), so this page's body is hidden there.
 */
export default async function ChatIndex() {
  const { org, user } = await requireOrg();
  const list = await withOrg(org.id, (tx) => listMyConversations(tx, org.id, user.id));
  const t = await getT();
  if (list[0]) {
    const h = await headers();
    const phone = h.get("sec-ch-ua-mobile") === "?1" || /Mobi|Android|iPhone|iPod/i.test(h.get("user-agent") ?? "");
    if (!phone) redirect(`/chat/${list[0].id}`);
    // A phone-like browser on a wide screen (rare): open it on the client once we know the width
    return (
      <div className="flex h-full items-center justify-center p-6 text-center text-[14px] text-muted">
        <OpenFirst id={list[0].id} />
        {t("chat.pages.pickConversation")}
      </div>
    );
  }
  return (
    <div className="flex h-full flex-col items-center justify-center p-6 text-center">
      <span className="inline-flex h-16 w-16 items-center justify-center rounded-[20px] bg-tint text-brand-text"><Icon name="chat" size={28} /></span>
      <h1 className="mt-[18px] mb-1.5 text-[18px] font-bold text-text">{t("chat.pages.noConversationsTitle")}</h1>
      <p className="max-w-[340px] text-[14px] leading-[21px] text-text2">{t("chat.pages.noConversationsBody")}</p>
      <div className="mt-[18px] flex flex-wrap justify-center gap-2">
        <NewConversationButton mode="dm" />
        <Link href="/chat/browse" className={`${btn.secondary} h-9 px-3.5 text-[13px] whitespace-nowrap`}>{t("chat.pages.browseChannels")}</Link>
      </div>
    </div>
  );
}
