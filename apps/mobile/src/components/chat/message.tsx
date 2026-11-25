import type { ChatMessagePayload } from "@connect/shared";
import { Image } from "expo-image";
import { memo, useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Icon } from "@/components/icon";
import { Avatar } from "@/components/kit";
import { useTheme } from "@/hooks/use-theme";
import { authedSource } from "@/lib/upload";
import { MessageText, openLink, plainLine } from "./message-text";
import { TaskCard } from "./task-card";
import { fmtTime } from "@/lib/dates";

export const plainBody = (body: string, name: (id: string) => string) => body.replace(/<!team:[0-9a-f-]{36}\|([^>\n]{1,80})>/g, "@$1").replace(/<@([A-Za-z0-9_-]+)>/g, (_, id: string) => `@${name(id)}`).replace(/\*\*(.+?)\*\*/g, "$1").replace(/`([^`]+)`/g, "$1").replace(/(^|\s)_([^_\n]+)_(?=\s|$|[.,!?])/g, "$1$2").replace(/~([^~\n]+)~/g, "$1");
/** "3:05 PM" or "15:05" (Settings → Appearance → Clock). */
export const timeOf = (iso: string) => fmtTime(iso);

function Thumb({ id }: { id: string }) {
  const [src, setSrc] = useState<{ uri: string; headers?: Record<string, string> } | null>(null);
  useEffect(() => {
    void authedSource(`/api/chat/files/${id}`).then(setSrc);
  }, [id]);
  return src ? <Image source={src} style={{ width: 220, height: 150, borderRadius: 12 }} contentFit="cover" accessibilityIgnoresInvertColors /> : <View style={{ width: 220, height: 150, borderRadius: 12 }} />;
}

type Quote = { id: string; authorId: string | null; text: string };
type Preview = { url?: string; site?: string; title?: string; description?: string; image?: string };

/** "Replying to" block inside the bubble (design parts.py → quote: bar + author + one line). */
function QuoteBlock({ q, name, own }: { q: Quote; name: (id: string) => string; own: boolean }) {
  const c = useTheme();
  return (
    <View accessibilityLabel={`Quoting ${q.authorId ? name(q.authorId) : "someone"}: ${plainLine(q.text, name)}`} style={{ flexDirection: "row", gap: 8, marginBottom: 6, borderRadius: 8, paddingVertical: 6, paddingRight: 10, paddingLeft: 8, backgroundColor: own ? "rgba(255,255,255,0.15)" : c.hover }}>
      <View style={{ width: 3, borderRadius: 2, backgroundColor: own ? "rgba(255,255,255,0.7)" : c.brand }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontSize: 12, fontWeight: "700", color: own ? c.onBrand : c.text }}>{q.authorId ? name(q.authorId) : "Someone"}</Text>
        <Text numberOfLines={2} style={{ fontSize: 12, lineHeight: 16, color: own ? c.onBrand : c.text2, opacity: own ? 0.85 : 1 }}>{plainLine(q.text, name)}</Text>
      </View>
    </View>
  );
}

type Forwarded = { id: string; conversationId: string; from: string; authorId: string | null; text: string; createdAt: string; files?: { name: string }[] };

/** "↪ Forwarded from #sales" block inside the bubble: who wrote the original, when, its text and file names. */
function ForwardBlock({ f, name, me, own }: { f: Forwarded; name: (id: string) => string; me?: string; own: boolean }) {
  const c = useTheme();
  const sub = own ? c.onBrand : c.text2;
  return (
    <View style={{ marginBottom: 6, borderLeftWidth: 3, borderLeftColor: own ? "rgba(255,255,255,0.7)" : c.border2, borderRadius: 8, paddingVertical: 6, paddingHorizontal: 10, backgroundColor: own ? "rgba(255,255,255,0.15)" : c.hover, gap: 2 }}>
      <Text style={{ fontSize: 11, fontWeight: "600", color: sub, opacity: own ? 0.85 : 1 }}>↪ Forwarded from {f.from}</Text>
      <Text style={{ fontSize: 12, fontWeight: "700", color: own ? c.onBrand : c.text }}>
        {f.authorId ? name(f.authorId) : "Someone"}
        <Text style={{ fontWeight: "400", color: own ? c.onBrand : c.muted }}> · {new Date(f.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</Text>
      </Text>
      {f.text ? <MessageText body={f.text} name={name} me={me} own={own} /> : null}
      {f.files?.length ? <Text style={{ fontSize: 12, color: sub }}>📎 {f.files.map((x) => x.name).join(", ")}</Text> : null}
    </View>
  );
}

/** Link preview card under the bubble (same as the website's LinkPreview): site, title, description, picture. */
function LinkPreview({ p, own }: { p: Preview; own: boolean }) {
  const c = useTheme();
  if (!p.url || (!p.title && !p.description)) return null;
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={`${p.title ?? p.url}, opens in browser`} onPress={() => openLink(p.url!)}
      style={({ pressed }) => ({ marginTop: 6, alignSelf: own ? "flex-end" : "flex-start", width: 280, maxWidth: "100%", flexDirection: "row", gap: 10, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: pressed ? c.hover : c.surface })}>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        {p.site ? <Text style={{ fontSize: 12, color: c.muted }} numberOfLines={1}>{p.site}</Text> : null}
        {p.title ? <Text style={{ fontSize: 14, fontWeight: "600", color: c.brandText }} numberOfLines={2}>{p.title}</Text> : null}
        {p.description ? <Text style={{ fontSize: 13, color: c.text2 }} numberOfLines={2}>{p.description}</Text> : null}
      </View>
      {p.image && /^https:\/\//.test(p.image) ? <Image source={{ uri: p.image }} style={{ width: 64, height: 64, borderRadius: 10 }} contentFit="cover" accessibilityIgnoresInvertColors /> : null}
    </Pressable>
  );
}

type Props = {
  m: ChatMessagePayload;
  name: (id: string) => string;
  me?: string;
  onLongPress: (m: ChatMessagePayload) => void;
  onOpenThread?: (m: ChatMessagePayload) => void;
  onReact?: (m: ChatMessagePayload, emoji: string) => void;
  /** Same author as the message above, a few minutes apart: no avatar / name line */
  compact?: boolean;
  presence?: "online" | "away" | "busy" | "offline" | null;
  /** For my newest message: "Read" when someone else has read up to it, "Sent" otherwise */
  receipt?: "read" | "sent" | null;
};

/**
 * One message as a bubble (design parts.py → incoming / outgoing): other people on the left with avatar and name,
 * my messages on the right in brand colour; reactions, thread summary and attachments under the bubble.
 */
export const MessageRow = memo(function MessageRow({ m, name, me, onLongPress, onOpenThread, onReact, compact, presence, receipt }: Props) {
  const c = useTheme();
  if (m.kind === "system") return <Text style={{ color: c.text2, fontSize: 13, textAlign: "center", paddingVertical: 8, paddingHorizontal: 16 }}>{plainBody(m.body, name)}</Text>;
  const own = !!me && m.authorId === me;
  const card = m.kind === "card" && m.data?.type === "task" ? (m.data as { key?: string; taskId?: string; title?: string }) : null;
  const bot = !m.authorId ? (m.data as { bot?: { name?: string } } | null)?.bot?.name : null;
  const quote = !m.deletedAt ? ((m.data as { quote?: Quote } | null)?.quote ?? null) : null;
  const preview = !m.deletedAt ? ((m.data as { preview?: Preview } | null)?.preview ?? null) : null;
  const fwd = !m.deletedAt ? ((m.data as { forwarded?: Forwarded } | null)?.forwarded ?? null) : null;
  const author = own ? "You" : bot ? `${bot} · BOT` : name(m.authorId ?? "");
  const bubbleIn = { alignSelf: "flex-start", maxWidth: "100%", backgroundColor: c.raised, borderWidth: 1, borderColor: c.border, borderRadius: 14, borderTopLeftRadius: compact ? 14 : 4, paddingHorizontal: 14, paddingVertical: 9 } as const;
  const bubbleOut = { alignSelf: "flex-end", maxWidth: "100%", backgroundColor: c.brand, borderRadius: 14, borderBottomRightRadius: 4, paddingHorizontal: 14, paddingVertical: 9 } as const;
  const content = m.deletedAt ? (
    <View style={own ? { ...bubbleOut, backgroundColor: c.hover } : bubbleIn}><Text style={{ color: c.muted, fontStyle: "italic", fontSize: 14 }}>Message deleted</Text></View>
  ) : (
    <>
      {card ? (
        <View style={{ alignSelf: own ? "flex-end" : "flex-start" }}>
          {!!m.body && <Text style={{ color: c.text2, fontSize: 13, marginBottom: 2 }}>created a task</Text>}
          <TaskCard taskId={card.taskId} taskKey={card.key} fallbackTitle={card.title} />
        </View>
      ) : m.body || quote || fwd ? (
        <View style={own ? bubbleOut : bubbleIn}>
          {quote ? <QuoteBlock q={quote} name={name} own={own} /> : null}
          {fwd ? <ForwardBlock f={fwd} name={name} me={me} own={own} /> : null}
          {m.body ? <MessageText body={m.body} name={name} me={me} own={own} /> : null}
        </View>
      ) : null}
      {preview ? <LinkPreview p={preview} own={own} /> : null}
      {m.attachments.map((a) => (
        <View key={a.id} style={{ marginTop: 4, alignSelf: own ? "flex-end" : "flex-start" }}>
          {a.mime.startsWith("image/") ? <Thumb id={a.id} /> : (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, width: 250, maxWidth: "100%", padding: 10, borderRadius: 12, backgroundColor: c.raised, borderWidth: 1, borderColor: c.border }}>
              <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: c.tint, alignItems: "center", justifyContent: "center" }}><Icon name="file" size={18} color={c.brandText} /></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ color: c.text, fontSize: 14, fontWeight: "600" }} numberOfLines={1}>{a.name}</Text>
                <Text style={{ color: c.muted, fontSize: 12 }}>{a.mime.split("/")[1]?.toUpperCase() ?? "File"} · {Math.max(1, Math.round(a.size / 1024))} KB</Text>
              </View>
            </View>
          )}
        </View>
      ))}
    </>
  );
  const reactions = m.reactions.length > 0 && !m.deletedAt && (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6, justifyContent: own ? "flex-end" : "flex-start" }}>
      {m.reactions.map((r) => {
        const mine = !!me && r.userIds.includes(me);
        return (
          <Pressable key={r.emoji} accessibilityRole="button" accessibilityState={{ selected: mine }} accessibilityLabel={`${r.emoji} ${r.userIds.length} reactions${mine ? ", including you" : ""}`} onPress={() => onReact?.(m, r.emoji)}
            style={{ flexDirection: "row", alignItems: "center", gap: 4, height: 26, paddingHorizontal: 9, borderRadius: 13, backgroundColor: mine ? c.tint : c.surface, borderWidth: 1, borderColor: mine ? c.brand : c.border }}>
            <Text style={{ fontSize: 14 }}>{r.emoji}</Text>
            <Text style={{ fontSize: 12, fontWeight: "600", color: mine ? c.brandText : c.text2 }}>{r.userIds.length}</Text>
          </Pressable>
        );
      })}
    </View>
  );
  const thread = onOpenThread && m.replyCount > 0 && (
    <Pressable onPress={() => onOpenThread(m)} hitSlop={6} accessibilityRole="button" style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6, alignSelf: own ? "flex-end" : "flex-start" }}>
      <Icon name="thread" size={14} color={c.brandText} strokeWidth={2} />
      <Text style={{ color: c.brandText, fontSize: 13, fontWeight: "700" }}>{m.replyCount} {m.replyCount === 1 ? "reply" : "replies"}</Text>
      {m.lastReplyAt ? <Text style={{ color: c.muted, fontSize: 12 }}>Last reply {timeOf(m.lastReplyAt)}</Text> : null}
      <Icon name="right" size={14} color={c.muted} />
    </Pressable>
  );
  const pin = m.pinned && !m.deletedAt ? (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 2, alignSelf: own ? "flex-end" : "flex-start" }}>
      <Icon name="pin" size={12} color={c.warning} strokeWidth={2} />
      <Text style={{ color: c.warning, fontSize: 12, fontWeight: "600" }}>Pinned</Text>
    </View>
  ) : null;

  if (own) {
    return (
      <Pressable onLongPress={() => !m.deletedAt && onLongPress(m)} delayLongPress={300} accessibilityHint="Long-press for options" style={({ pressed }) => ({ paddingHorizontal: 14, paddingTop: compact ? 2 : 8, paddingBottom: 2, paddingLeft: 56, opacity: pressed ? 0.85 : 1 })}>
        {pin}
        {content}
        {reactions}
        {thread}
        {(!compact || receipt) && (
          <View style={{ flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 6, marginTop: 4 }}>
            <Text style={{ color: c.muted, fontSize: 12 }}>{timeOf(m.createdAt)}{m.editedAt ? " · edited" : ""}</Text>
            {receipt === "read" ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}><Text style={{ color: c.muted, fontSize: 12 }}>·</Text><Icon name="checks" size={14} color={c.brandText} strokeWidth={2} /><Text style={{ color: c.brandText, fontSize: 12 }}>Read</Text></View>
            ) : receipt === "sent" ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}><Text style={{ color: c.muted, fontSize: 12 }}>·</Text><Icon name="check" size={14} color={c.muted} strokeWidth={2} /><Text style={{ color: c.muted, fontSize: 12 }}>Sent</Text></View>
            ) : null}
          </View>
        )}
      </Pressable>
    );
  }
  return (
    <Pressable onLongPress={() => !m.deletedAt && onLongPress(m)} delayLongPress={300} accessibilityHint="Long-press for options" style={({ pressed }) => ({ flexDirection: "row", gap: 10, paddingLeft: 12, paddingRight: 40, paddingTop: compact ? 2 : 8, paddingBottom: 2, opacity: pressed ? 0.85 : 1 })}>
      {compact ? <View style={{ width: 36 }} /> : <Avatar id={m.authorId ?? m.id} name={bot ?? name(m.authorId ?? "")} size={36} presence={presence} ring={c.well} />}
      <View style={{ flex: 1, minWidth: 0 }}>
        {!compact && (
          <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, marginBottom: 3 }}>
            <Text style={{ color: c.text, fontSize: 14, fontWeight: "700", flexShrink: 1 }} numberOfLines={1}>{author}</Text>
            <Text style={{ color: c.muted, fontSize: 12 }}>{timeOf(m.createdAt)}{m.editedAt ? " · edited" : ""}</Text>
          </View>
        )}
        {pin}
        {content}
        {reactions}
        {thread}
      </View>
    </Pressable>
  );
});

/** "Yesterday" pill between days (design parts.py → date_divider). */
export function DateDivider({ label }: { label: string }) {
  const c = useTheme();
  return (
    <View accessibilityRole="header" style={{ flexDirection: "row", alignItems: "center", gap: 12, marginVertical: 12, paddingHorizontal: 14 }}>
      <View style={{ flex: 1, height: 1, backgroundColor: c.border }} />
      <Text style={{ fontSize: 12, fontWeight: "600", color: c.text2, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, overflow: "hidden" }}>{label}</Text>
      <View style={{ flex: 1, height: 1, backgroundColor: c.border }} />
    </View>
  );
}

/** Red "New messages" line at the first unread message (design parts.py → new_divider). */
export function NewDivider() {
  const c = useTheme();
  return (
    <View accessibilityLabel="New messages" style={{ flexDirection: "row", alignItems: "center", gap: 10, marginVertical: 10, paddingHorizontal: 14 }}>
      <View style={{ flex: 1, height: 1, backgroundColor: c.danger }} />
      <Text style={{ fontSize: 12, fontWeight: "700", color: c.danger }}>New messages</Text>
    </View>
  );
}

/** "Ananya is typing…" with three dots (design parts.py → typing). */
export function TypingLine({ names }: { names: string[] }) {
  const c = useTheme();
  if (!names.length) return null;
  return (
    <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 22, paddingHorizontal: 16 }}>
      <View style={{ flexDirection: "row", gap: 3 }}>{[0, 1, 2].map((i) => <View key={i} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: c.muted, opacity: 0.5 + i * 0.25 }} />)}</View>
      <Text style={{ color: c.text2, fontSize: 12 }}><Text style={{ fontWeight: "600" }}>{names.slice(0, 3).join(", ")}</Text> {names.length > 1 ? "are" : "is"} typing…</Text>
    </View>
  );
}

/** Day label for date dividers: Today / Yesterday / Mon, 23 Nov. */
export function dayLabel(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return "Today";
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
}
