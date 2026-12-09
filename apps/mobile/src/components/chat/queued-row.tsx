import type { ChatMessagePayload } from "@connect/shared";
import { Pressable, View } from "react-native";
import { MessageRow } from "@/components/chat/message";
import { Icon } from "@/components/icon";
import { T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { t as tr } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n";
import { discard, retry, type Outgoing } from "@/lib/outbox";
import { showSheet } from "@/lib/sheet";

/** Tap on a waiting / failed message: Retry (or Try sending now) and Delete. Chat and thread screens. */
export function queuedMenu(o: Outgoing) {
  showSheet(o.state === "failed" ? (o.error ? tr("chat.notSentWhy", { error: o.error }) : tr("chat.notSent")) : o.state === "sending" ? tr("chat.sending") : tr("chat.waiting"), [
    ...(o.state === "sending" ? [] : [{ label: o.state === "failed" ? tr("chat.retry") : tr("chat.trySendingNow"), icon: "send" as const, onPress: () => retry(o.clientId) }]),
    { label: tr("chat.deleteMessage"), icon: "x", destructive: true, onPress: () => discard(o.clientId) },
  ]);
}

/** A message waiting in the send queue: my bubble, dimmed, with "Waiting for connection…" or "Not sent". */
export function QueuedRow({ o, me, name, onPress }: { o: Outgoing; me: string | undefined; name: (id: string | null | undefined) => string; onPress: () => void }) {
  const c = useTheme();
  const t = useT();
  const failed = o.state === "failed";
  const m: ChatMessagePayload = {
    id: o.clientId, conversationId: o.conversationId, seq: Number.MAX_SAFE_INTEGER, authorId: me ?? null, kind: "text",
    body: o.body || (o.attachmentIds.length ? `📎 ${t("common.files", { count: o.attachmentIds.length })}` : ""),
    threadRootId: o.threadRootId, replyCount: 0, lastReplyAt: null, editedAt: null, deletedAt: null, createdAt: o.createdAt, clientId: o.clientId,
    data: null, reactions: [], attachments: [], pinned: false,
  };
  const label = failed ? t("chat.notSentTap") : o.state === "sending" ? t("chat.sending") : t("chat.waitingDots");
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}: ${o.body}`}>
      <View style={{ opacity: failed ? 0.75 : 0.6 }}>
        <MessageRow m={m} me={me} name={name} compact={false} presence={null} receipt={null} onLongPress={onPress} />
      </View>
      <View style={{ flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 4, paddingHorizontal: 14, paddingBottom: 6 }}>
        <Icon name={failed ? "alert" : "clock"} size={13} color={failed ? c.danger : c.muted} strokeWidth={2} />
        <T size={12} style={{ color: failed ? c.danger : c.muted }}>{label}</T>
      </View>
    </Pressable>
  );
}
