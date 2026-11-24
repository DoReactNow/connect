import type { ChatMessagePayload } from "@connect/shared";
import { Image } from "expo-image";
import { router } from "expo-router";
import { memo, useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { T } from "@/components/ui";
import { Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { authedSource } from "@/lib/upload";

export const plainBody = (body: string, name: (id: string) => string) => body.replace(/<@([A-Za-z0-9_-]+)>/g, (_, id: string) => `@${name(id)}`).replace(/\*\*(.+?)\*\*/g, "$1").replace(/`([^`]+)`/g, "$1");
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

function Thumb({ id }: { id: string }) {
  const [src, setSrc] = useState<{ uri: string; headers?: Record<string, string> } | null>(null);
  useEffect(() => {
    void authedSource(`/api/chat/files/${id}`).then(setSrc);
  }, [id]);
  return src ? <Image source={src} style={{ width: 200, height: 150, borderRadius: Radius.md }} contentFit="cover" accessibilityIgnoresInvertColors /> : null;
}

export const MessageRow = memo(function MessageRow({ m, name, me, onLongPress, onOpenThread, compact }: { m: ChatMessagePayload; name: (id: string) => string; me?: string; onLongPress: (m: ChatMessagePayload) => void; onOpenThread?: (m: ChatMessagePayload) => void; compact?: boolean }) {
  const c = useTheme();
  if (m.kind === "system") return <T tone="muted" size={13} style={{ textAlign: "center", paddingVertical: Spacing.two }}>{plainBody(m.body, name)}</T>;
  const card = m.kind === "card" && m.data?.type === "task" ? (m.data as { key?: string; title?: string }) : null;
  return (
    <Pressable onLongPress={() => !m.deletedAt && onLongPress(m)} delayLongPress={300} accessibilityHint="Long-press for options" style={({ pressed }) => ({ paddingHorizontal: Spacing.four, paddingVertical: compact ? 2 : Spacing.two, backgroundColor: pressed ? c.hover : m.pinned ? c.warnTint : "transparent" })}>
      {!compact && (
        <View style={{ flexDirection: "row", gap: Spacing.two, alignItems: "baseline" }}>
          <T weight="700">{m.authorId === me ? "You" : !m.authorId && (m.data as { bot?: { name?: string } } | null)?.bot?.name ? `${(m.data as { bot: { name: string } }).bot.name} · BOT` : name(m.authorId ?? "")}</T>
          <T tone="muted" size={12}>{time(m.createdAt)}{m.editedAt ? " · edited" : ""}{m.pinned ? " · 📌" : ""}</T>
        </View>
      )}
      {m.deletedAt ? (
        <T tone="muted" style={{ fontStyle: "italic" }}>Message deleted</T>
      ) : card ? (
        <Pressable onPress={() => card.key && router.push(`/task/${card.key}`)} style={{ marginTop: 4, borderWidth: 1, borderColor: c.border2, borderRadius: Radius.md, padding: Spacing.three, backgroundColor: c.surface }}>
          <T tone="muted" size={12}>{card.key} · task</T>
          <T weight="600">{plainBody(m.body || card.title || "Task", name)}</T>
          <T tone="brandText" size={13}>Open task</T>
        </Pressable>
      ) : (
        !!m.body && <T selectable={false} style={{ lineHeight: 21 }}>{plainBody(m.body, name)}</T>
      )}
      {m.attachments.map((a) => (
        <View key={a.id} style={{ marginTop: 6 }}>
          {a.mime.startsWith("image/") ? <Thumb id={a.id} /> : <T tone="brandText">📎 {a.name} · {Math.max(1, Math.round(a.size / 1024))} KB</T>}
        </View>
      ))}
      {m.reactions.length > 0 && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 4 }}>
          {m.reactions.map((r) => (
            <View key={r.emoji} style={{ flexDirection: "row", gap: 4, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 12, backgroundColor: me && r.userIds.includes(me) ? c.tint : c.well, borderWidth: 1, borderColor: c.border }}>
              <T size={13}>{r.emoji}</T>
              <T size={13} tone="text2">{r.userIds.length}</T>
            </View>
          ))}
        </View>
      )}
      {onOpenThread && m.replyCount > 0 && (
        <Pressable onPress={() => onOpenThread(m)} hitSlop={8}>
          <T tone="brandText" size={13} weight="600" style={{ marginTop: 4 }}>{m.replyCount} {m.replyCount === 1 ? "reply" : "replies"}</T>
        </Pressable>
      )}
    </Pressable>
  );
});
