"use client";

import { Icon } from "../icons";
import { btn } from "../ui";
import { openNewConversation, useChat } from "./chat-shell";
import { useT } from "@/lib/i18n/client";

/** Button for empty states on the chat pages: opens the sidebar's New message / New channel dialog. */
export function NewConversationButton({ mode, label, variant = "primary" }: { mode: "channel" | "dm"; label?: string; variant?: "primary" | "secondary" }) {
  const { canCreateChannels } = useChat();
  const t = useT();
  if (mode === "channel" && !canCreateChannels) return null;
  return (
    <button type="button" onClick={() => openNewConversation(mode)} className={`${btn[variant]} h-9 px-3.5 text-[13px] whitespace-nowrap`}>
      <Icon name={mode === "dm" ? "compose" : "hash"} size={16} />
      {label ?? (mode === "dm" ? t("chat.sidebar.newMessage") : t("chat.newConv.createAChannel"))}
    </button>
  );
}
