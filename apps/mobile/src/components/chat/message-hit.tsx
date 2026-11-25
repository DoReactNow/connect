import type { ChatMessagePayload } from "@connect/shared";
import { Pressable, View } from "react-native";
import { Avatar } from "@/components/kit";
import { T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { fmtDateTime } from "@/lib/dates";
import { usePeople } from "@/lib/me";
import { useT } from "@/lib/i18n";

/**
 * One message found by search (Chats search box and the Search messages screen): who, which chat, when, and the text
 * with the searched words in bold.
 */
export function MessageHit({ m, q, chatName, onPress }: { m: ChatMessagePayload; q: string; chatName: string; onPress: () => void }) {
  const c = useTheme();
  const t = useT();
  const people = usePeople();
  // Message text as plain words, with the searched words shown in bold
  const text = m.body.replace(/<@([^>]+)>/g, (_, id: string) => `@${people.name(id)}`).replace(/```[\s\S]*?```/g, (x) => x.replace(/```/g, "")).replace(/[*_`~>]/g, "").replace(/\s+/g, " ").trim();
  const words = q.trim().split(/\s+/).filter((w) => w.length > 1).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const shown = words.length ? text.split(new RegExp(`(${words.join("|")})`, "ig")).map((part, i) => (i % 2 ? <T key={i} size={14} weight="700">{part}</T> : part)) : text;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={t("chat.hitA11y", { name: people.name(m.authorId), chat: chatName, text })}
      style={({ pressed }) => ({ flexDirection: "row", gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.border, backgroundColor: pressed ? c.hover : "transparent" })}>
      <Avatar id={m.authorId} name={people.name(m.authorId)} size={36} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }}>
          <T size={14} weight="700" numberOfLines={1} style={{ flexShrink: 1 }}>{people.name(m.authorId)}</T>
          <T size={12} tone="muted" numberOfLines={1} style={{ flex: 1 }}>{chatName}{m.threadRootId ? t("chat.threadTag") : ""}</T>

          <T size={12} tone="muted">{fmtDateTime(m.createdAt, { day: "numeric", month: "short" })}</T>
        </View>
        <T size={14} tone="text2" numberOfLines={3}>{text ? shown : m.attachments.length ? `📎 ${m.attachments.map((a) => a.name).join(", ")}` : ""}</T>
      </View>
    </Pressable>
  );
}
