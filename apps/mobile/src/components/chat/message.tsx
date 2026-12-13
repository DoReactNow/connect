import { fmtDuration, GIPHY_MEDIA_RE, isVoiceAttachment, type ChatMessagePayload } from "@connect/shared";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { memo, useEffect, useRef, useState } from "react";
import { Pressable, Text, View, type AccessibilityActionEvent } from "react-native";
import ReanimatedSwipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import Animated, { interpolate, useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import { Icon } from "@/components/icon";
import { Avatar } from "@/components/kit";
import { useTheme } from "@/hooks/use-theme";
import { showSheet } from "@/lib/sheet";
import { canQuoteMobileMessage } from "@/lib/message-menu-helper";
import { authedSource } from "@/lib/upload";
import { MessageText, openLink, plainLine } from "./message-text";
import { TaskCard } from "./task-card";
import { fmtDate, fmtTime } from "@/lib/dates";
import { useT } from "@/lib/i18n";
import { useMe } from "@/lib/me";
import { t as tr } from "@/lib/i18n/core";
import { CustomEmojiImage, go, hideTranslation, openAttachment, openFileInBrowser, useChatExtras, useTranslation } from "./round2";
import { PollCard } from "./poll-card";

export const plainBody = (body: string, name: (id: string) => string) => body.replace(/<!team:[0-9a-f-]{36}\|([^>\n]{1,80})>/g, "@$1").replace(/<@([A-Za-z0-9_-]+)>/g, (_, id: string) => `@${name(id)}`).replace(/\*\*(.+?)\*\*/g, "$1").replace(/`([^`]+)`/g, "$1").replace(/(^|\s)_([^_\n]+)_(?=\s|$|[.,!?])/g, "$1$2").replace(/~([^~\n]+)~/g, "$1");
/** "3:05 PM" or "15:05" (Settings → Appearance → Clock). */
export const timeOf = (iso: string) => fmtTime(iso);

function Thumb({ id, name, onPress, onLongPress }: { id: string; name: string; onPress: () => void; onLongPress?: () => void }) {
  const t = useT();
  const [src, setSrc] = useState<{ uri: string; headers?: Record<string, string> } | null>(null);
  useEffect(() => {
    void authedSource(`/api/chat/files/${id}`).then(setSrc);
  }, [id]);
  return (
    <Pressable accessibilityRole="imagebutton" accessibilityLabel={t("chat.opensFull", { name })} onPress={onPress} onLongPress={onLongPress} delayLongPress={300}>
      {src ? <Image source={src} style={{ width: 220, height: 150, borderRadius: 12 }} contentFit="cover" accessibilityIgnoresInvertColors /> : <View style={{ width: 220, height: 150, borderRadius: 12 }} />}
    </Pressable>
  );
}

/** "Voice message · 0:42" — plays in the in-app browser (recording on the phone needs a new app build). */
function VoiceRow({ a, own, onLongPress }: { a: ChatMessagePayload["attachments"][number]; own: boolean; onLongPress?: () => void }) {
  const c = useTheme();
  const t = useT();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t("chat.voiceA11y", { len: a.width ? `, ${fmtDuration(a.width)}` : "" })} onPress={() => void openFileInBrowser(a)} onLongPress={onLongPress} delayLongPress={300}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, width: 230, maxWidth: "100%", padding: 8, paddingRight: 12, borderRadius: 22, backgroundColor: own ? (pressed ? c.brandHover : c.brand) : pressed ? c.hover : c.raised, borderWidth: own ? 0 : 1, borderColor: c.border })}>
      <View style={{ width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: own ? "rgba(255,255,255,0.2)" : c.tint }}>
        <Icon name="play" size={16} color={own ? c.onBrand : c.brandText} strokeWidth={2} />
      </View>
      <Text style={{ flex: 1, color: own ? c.onBrand : c.text, fontSize: 14, fontWeight: "600" }} numberOfLines={1}>{t("chat.voiceMessage")}{a.width ? ` · ${fmtDuration(a.width)}` : ""}</Text>
    </Pressable>
  );
}

/** A GIF message (its text is a Giphy address): the animated picture. */
function Gif({ url, own }: { url: string; own: boolean }) {
  const c = useTheme();
  const [ratio, setRatio] = useState(1.3);
  return (
    <View style={{ alignSelf: own ? "flex-end" : "flex-start", gap: 2, alignItems: own ? "flex-end" : "flex-start" }}>
      <Image source={{ uri: url }} autoplay onLoad={(e) => e.source.width && e.source.height && setRatio(e.source.width / e.source.height)} style={{ width: 220, aspectRatio: ratio, maxHeight: 260, borderRadius: 12, backgroundColor: c.hover }} contentFit="cover" accessibilityLabel="GIF" />
      <Text style={{ fontSize: 10, fontWeight: "600", letterSpacing: 0.5, color: c.muted }}>GIPHY</Text>
    </View>
  );
}

/** Translation under the message (only I see it; Translate in the long-press menu). */
function Translation({ id, own }: { id: string; own: boolean }) {
  const c = useTheme();
  const tt = useT();
  const t = useTranslation(id);
  if (!t) return null;
  return (
    <View accessibilityLiveRegion="polite" style={{ marginTop: 4, alignSelf: own ? "flex-end" : "flex-start", maxWidth: "100%", borderLeftWidth: 3, borderLeftColor: c.brand, borderRadius: 8, backgroundColor: c.surface, paddingVertical: 6, paddingHorizontal: 10, gap: 2 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text style={{ fontSize: 11, fontWeight: "600", color: c.text2, flexShrink: 1 }}>{tt("chat.onlyYou", { lang: tt(t.lang === "hi" ? "chat.langHi" : "chat.langEn") })}</Text>
        <Text accessibilityRole="button" onPress={() => hideTranslation(id)} style={{ fontSize: 11, fontWeight: "700", color: c.brandText }}>{tt("chat.hide")}</Text>
      </View>
      <Text selectable style={{ fontSize: 14, lineHeight: 20, color: t.error ? c.danger : t.text === null ? c.muted : c.text }}>{t.error ?? t.text ?? tt("chat.translating")}</Text>
    </View>
  );
}

/** A reaction: normal emoji, or ":name:" of the team's own. */
function Glyph({ value }: { value: string }) {
  const { emojiMap } = useChatExtras();
  const m = /^:([a-z0-9_-]{2,32}):$/.exec(value);
  const url = m ? emojiMap.get(m[1]!) : undefined;
  return url ? <CustomEmojiImage url={url} name={m![1]!} size={16} /> : <Text style={{ fontSize: 14 }}>{value}</Text>;
}

type Quote = { id: string; authorId: string | null; text: string };
type Preview = { url?: string; site?: string; title?: string; description?: string; image?: string };

/** "Replying to" block inside the bubble (design parts.py → quote: bar + author + one line). */
function QuoteBlock({ q, name, own }: { q: Quote; name: (id: string) => string; own: boolean }) {
  const c = useTheme();
  const t = useT();
  return (
    <View accessibilityLabel={t("chat.quoting", { name: q.authorId ? name(q.authorId) : t("common.someone"), text: plainLine(q.text, name) })} style={{ flexDirection: "row", gap: 8, marginBottom: 6, borderRadius: 8, paddingVertical: 6, paddingRight: 10, paddingLeft: 8, backgroundColor: own ? "rgba(255,255,255,0.15)" : c.hover }}>
      <View style={{ width: 3, borderRadius: 2, backgroundColor: own ? "rgba(255,255,255,0.7)" : c.brand }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontSize: 12, fontWeight: "700", color: own ? c.onBrand : c.text }}>{q.authorId ? name(q.authorId) : t("common.someone")}</Text>
        <Text numberOfLines={2} style={{ fontSize: 12, lineHeight: 16, color: own ? c.onBrand : c.text2, opacity: own ? 0.85 : 1 }}>{plainLine(q.text, name)}</Text>
      </View>
    </View>
  );
}

type Forwarded = { id: string; conversationId: string; from: string; authorId: string | null; text: string; createdAt: string; files?: { name: string }[] };

/** "↪ Forwarded from #sales" block inside the bubble: who wrote the original, when, its text and file names. */
function ForwardBlock({ f, name, me, own }: { f: Forwarded; name: (id: string) => string; me?: string; own: boolean }) {
  const c = useTheme();
  const t = useT();
  const sub = own ? c.onBrand : c.text2;
  return (
    <View style={{ marginBottom: 6, borderLeftWidth: 3, borderLeftColor: own ? "rgba(255,255,255,0.7)" : c.border2, borderRadius: 8, paddingVertical: 6, paddingHorizontal: 10, backgroundColor: own ? "rgba(255,255,255,0.15)" : c.hover, gap: 2 }}>
      <Text style={{ fontSize: 11, fontWeight: "600", color: sub, opacity: own ? 0.85 : 1 }}>{t("chat.forwardedFrom", { from: f.from })}</Text>
      <Text style={{ fontSize: 12, fontWeight: "700", color: own ? c.onBrand : c.text }}>
        {f.authorId ? name(f.authorId) : t("common.someone")}
        <Text style={{ fontWeight: "400", color: own ? c.onBrand : c.muted }}> · {fmtDate(f.createdAt, { day: "numeric", month: "short" })}</Text>
      </Text>
      {f.text ? <MessageText body={f.text} name={name} me={me} own={own} /> : null}
      {f.files?.length ? <Text style={{ fontSize: 12, color: sub }}>📎 {f.files.map((x) => x.name).join(", ")}</Text> : null}
    </View>
  );
}

/** Link preview card under the bubble (same as the website's LinkPreview): site, title, description, picture. */
function LinkPreview({ p, own, onLongPress }: { p: Preview; own: boolean; onLongPress?: () => void }) {
  const c = useTheme();
  const t = useT();
  if (!p.url || (!p.title && !p.description)) return null;
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={t("chat.opensBrowser", { title: p.title ?? p.url })} onPress={() => openLink(p.url!)} onLongPress={onLongPress} delayLongPress={300}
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
  onAddReaction?: (m: ChatMessagePayload) => void;
  onQuote?: (m: ChatMessagePayload) => void;
  /** Same author as the message above, a few minutes apart: no avatar / name line */
  compact?: boolean;
  presence?: "online" | "away" | "busy" | "offline" | null;
  /** For my newest message: "Read" when someone else has read up to it, "Sent" otherwise */
  receipt?: "read" | "sent" | null;
  /** Groups and channels: who has read my newest message ("Seen by 3" → the names), like the website */
  seenBy?: string[] | null;
};

/**
 * One message as a bubble (design parts.py → incoming / outgoing): other people on the left with avatar and name,
 * my messages on the right in brand colour; reactions, thread summary and attachments under the bubble.
 */
export const MessageRow = memo(function MessageRow({ m, name, me, onLongPress, onOpenThread, onReact, onAddReaction, onQuote, compact, presence, receipt, seenBy }: Props) {
  const c = useTheme();
  const t = useT();
  const swipeRef = useRef<SwipeableMethods>(null);
  const blocked = useMe().me?.blocked ?? [];
  if (m.kind === "system") return <Text style={{ color: c.text2, fontSize: 13, textAlign: "center", paddingVertical: 8, paddingHorizontal: 16 }}>{plainBody(m.body, name)}</Text>;
  // Someone I blocked: the text, files and reactions are never drawn (several in a row show one line)
  if (m.authorId && blocked.includes(m.authorId))
    return compact ? null : (
      <Text accessibilityRole="button" onPress={() => go("/person/[id]", { id: m.authorId!, name: name(m.authorId!) })} style={{ color: c.muted, fontSize: 13, fontStyle: "italic", paddingVertical: 10, paddingHorizontal: 16 }}>{t("block.hidden")}</Text>
    );
  const hideBlocked = <X extends { authorId: string | null }>(x: X | null): X | null => (x?.authorId && blocked.includes(x.authorId) ? { ...x, text: t("block.hidden"), files: [] } : x);
  const handleLongPress = () => { if (!m.deletedAt) onLongPress(m); };
  // VoiceOver / TalkBack: the long-press menu as a named action (rotor "Actions" / TalkBack actions menu)
  const a11yActions = m.deletedAt
    ? {}
    : {
        accessibilityActions: [{ name: "longpress", label: t("chat.messageActions") }],
        onAccessibilityAction: (e: AccessibilityActionEvent) => {
          if (e.nativeEvent.actionName === "longpress") handleLongPress();
        },
      };
  const own = !!me && m.authorId === me;
  const card = m.kind === "card" && m.data?.type === "task" ? (m.data as { key?: string; taskId?: string; title?: string }) : null;
  const poll = m.kind === "card" && m.data?.type === "poll";
  const gif = m.kind === "text" && GIPHY_MEDIA_RE.test(m.body.trim()) ? m.body.trim() : null;
  const bot = !m.authorId ? (m.data as { bot?: { name?: string } } | null)?.bot?.name : null;
  const quote = !m.deletedAt ? hideBlocked((m.data as { quote?: Quote } | null)?.quote ?? null) : null;
  const preview = !m.deletedAt ? ((m.data as { preview?: Preview } | null)?.preview ?? null) : null;
  const fwd = !m.deletedAt ? hideBlocked((m.data as { forwarded?: Forwarded } | null)?.forwarded ?? null) : null;
  const author = own ? t("common.you") : bot ? t("chat.bot", { name: bot }) : name(m.authorId ?? "");
  // Tap someone's photo or name → their profile (long-press still opens the message menu)
  const openAuthor = () => m.authorId && go("/person/[id]", { id: m.authorId, name: name(m.authorId) });
  const bubbleIn = { alignSelf: "flex-start", maxWidth: "100%", backgroundColor: c.raised, borderWidth: 1, borderColor: c.border, borderRadius: 14, borderTopLeftRadius: compact ? 14 : 4, paddingHorizontal: 14, paddingVertical: 9 } as const;
  const bubbleOut = { alignSelf: "flex-end", maxWidth: "100%", backgroundColor: c.brand, borderRadius: 14, borderBottomRightRadius: 4, paddingHorizontal: 14, paddingVertical: 9 } as const;
  const content = m.deletedAt ? (
    <View style={own ? { ...bubbleOut, backgroundColor: c.hover } : bubbleIn}><Text style={{ color: c.muted, fontStyle: "italic", fontSize: 14 }}>{t("chat.messageDeleted")}</Text></View>
  ) : (
    <>
      {card ? (
        <View style={{ alignSelf: own ? "flex-end" : "flex-start" }}>
          {!!m.body && <Text style={{ color: c.text2, fontSize: 13, marginBottom: 2 }}>{t("chat.createdTask")}</Text>}
          <TaskCard taskId={card.taskId} taskKey={card.key} fallbackTitle={card.title} onLongPress={handleLongPress} />
        </View>
      ) : poll ? (
        <PollCard m={m} me={me} name={name} own={own} onLongPress={handleLongPress} />
      ) : gif && !quote && !fwd ? (
        <Gif url={gif} own={own} />
      ) : m.body || quote || fwd ? (
        // A reply's bubble is at least wide enough to read the quote (it used to shrink to "Done" and squash the quote
        // into a one-letter column — Amit 2026-12-09)
        <View style={[own ? bubbleOut : bubbleIn, quote || fwd ? { minWidth: 230 } : null]}>
          {quote ? <QuoteBlock q={quote} name={name} own={own} /> : null}
          {fwd ? <ForwardBlock f={fwd} name={name} me={me} own={own} /> : null}
          {m.body ? <MessageText body={m.body} name={name} me={me} own={own} /> : null}
        </View>
      ) : null}
      <Translation id={m.id} own={own} />
      {preview && !gif ? <LinkPreview p={preview} own={own} onLongPress={handleLongPress} /> : null}
      {m.attachments.map((a) => (
        <View key={a.id} style={{ marginTop: 4, alignSelf: own ? "flex-end" : "flex-start" }}>
          {isVoiceAttachment(a) ? <VoiceRow a={a} own={own} onLongPress={handleLongPress} /> : a.mime.startsWith("image/") ? <Thumb id={a.id} name={a.name} onPress={() => openAttachment(a, m.attachments)} onLongPress={handleLongPress} /> : (
            <Pressable accessibilityRole="button" accessibilityLabel={t("chat.opensInApp", { name: a.name })} onPress={() => openAttachment(a, m.attachments)} onLongPress={handleLongPress} delayLongPress={300}
              style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, width: 250, maxWidth: "100%", padding: 10, borderRadius: 12, backgroundColor: pressed ? c.hover : c.raised, borderWidth: 1, borderColor: c.border })}>
              <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: c.tint, alignItems: "center", justifyContent: "center" }}><Icon name="file" size={18} color={c.brandText} /></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ color: c.text, fontSize: 14, fontWeight: "600" }} numberOfLines={1}>{a.name}</Text>
                <Text style={{ color: c.muted, fontSize: 12 }}>{a.mime.split("/")[1]?.toUpperCase() ?? t("chat.fileKind")} · {Math.max(1, Math.round(a.size / 1024))} KB</Text>
              </View>
              <Icon name="right" size={16} color={c.muted} />
            </Pressable>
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
          <Pressable key={r.emoji} accessibilityRole="button" accessibilityState={{ selected: mine }} accessibilityLabel={`${t("chat.reactionsA11y", { emoji: r.emoji, count: r.userIds.length })}${mine ? t("chat.includingYou") : ""}`} onPress={() => onReact?.(m, r.emoji)}
            style={{ flexDirection: "row", alignItems: "center", gap: 4, height: 26, paddingHorizontal: 9, borderRadius: 13, backgroundColor: mine ? c.tint : c.surface, borderWidth: 1, borderColor: mine ? c.brand : c.border }}>
            <Glyph value={r.emoji} />
            <Text style={{ fontSize: 12, fontWeight: "600", color: mine ? c.brandText : c.text2 }}>{r.userIds.length}</Text>
          </Pressable>
        );
      })}
      {onAddReaction ? (
        <Pressable accessibilityRole="button" accessibilityLabel={t("messageMenu.addReaction")} onPress={() => onAddReaction(m)}
          style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", height: 26, width: 32, borderRadius: 13, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border }}>
          <Icon name="smile" size={14} color={c.text2} />
        </Pressable>
      ) : null}
    </View>
  );
  const thread = onOpenThread && m.replyCount > 0 && (
    <Pressable onPress={() => onOpenThread(m)} hitSlop={6} accessibilityRole="button" style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6, alignSelf: own ? "flex-end" : "flex-start" }}>
      <Icon name="thread" size={14} color={c.brandText} strokeWidth={2} />
      <Text style={{ color: c.brandText, fontSize: 13, fontWeight: "700" }}>{t("chat.replies", { count: m.replyCount })}</Text>
      {m.lastReplyAt ? <Text style={{ color: c.muted, fontSize: 12, flexShrink: 1 }} numberOfLines={1}>{t("chat.lastReply", { time: timeOf(m.lastReplyAt) })}</Text> : null}
      <Icon name="right" size={14} color={c.muted} />
    </Pressable>
  );
  const pin = m.pinned && !m.deletedAt ? (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 2, alignSelf: own ? "flex-end" : "flex-start" }}>
      <Icon name="pin" size={12} color={c.warning} strokeWidth={2} />
      <Text style={{ color: c.warning, fontSize: 12, fontWeight: "600" }}>{t("chat.pinned")}</Text>
    </View>
  ) : null;

  const row = own ? (
    <Pressable onLongPress={handleLongPress} delayLongPress={300} accessibilityHint={t("chat.longPressHint")} {...a11yActions} style={({ pressed }) => ({ paddingHorizontal: 14, paddingTop: compact ? 2 : 8, paddingBottom: 2, paddingLeft: 56, opacity: pressed ? 0.85 : 1 })}>
      {pin}
      {content}
      {reactions}
      {thread}
      {(!compact || receipt) && (
        <View style={{ flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 6, marginTop: 4 }}>
          <Text style={{ color: c.muted, fontSize: 12 }}>{timeOf(m.createdAt)}{m.editedAt && !m.deletedAt ? <Text accessibilityRole="button" accessibilityLabel={t("chat.editedA11y")} onPress={() => go("/edit-history", { id: m.id })} style={{ textDecorationLine: "underline" }}>{t("chat.editedTag")}</Text> : null}</Text>
          {receipt === "read" && seenBy && seenBy.length ? (
            <Pressable accessibilityRole="button" hitSlop={8} onPress={() => showSheet(t("chat.seenByTitle"), seenBy.map((u) => ({ label: name(u), icon: "checks" as const, onPress: () => {} })))} style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
              <Text style={{ color: c.muted, fontSize: 12 }}>·</Text><Icon name="checks" size={14} color={c.brandText} strokeWidth={2} /><Text style={{ color: c.brandText, fontSize: 12, textDecorationLine: "underline" }}>{t("chat.seenBy", { count: seenBy.length })}</Text>
            </Pressable>
          ) : receipt === "read" ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}><Text style={{ color: c.muted, fontSize: 12 }}>·</Text><Icon name="checks" size={14} color={c.brandText} strokeWidth={2} /><Text style={{ color: c.brandText, fontSize: 12 }}>{t("chat.read")}</Text></View>
          ) : receipt === "sent" ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}><Text style={{ color: c.muted, fontSize: 12 }}>·</Text><Icon name="check" size={14} color={c.muted} strokeWidth={2} /><Text style={{ color: c.muted, fontSize: 12 }}>{t("chat.sent")}</Text></View>
          ) : null}
        </View>
      )}
    </Pressable>
  ) : (
    <Pressable onLongPress={handleLongPress} delayLongPress={300} accessibilityHint={t("chat.longPressHint")} {...a11yActions} style={({ pressed }) => ({ flexDirection: "row", gap: 10, paddingLeft: 12, paddingRight: 40, paddingTop: compact ? 2 : 8, paddingBottom: 2, opacity: pressed ? 0.85 : 1 })}>
      {compact ? <View style={{ width: 36 }} /> : m.authorId ? (
        <Pressable accessibilityRole="button" accessibilityLabel={tr("profile.view")} accessibilityHint={author} hitSlop={4} onPress={openAuthor} onLongPress={handleLongPress} delayLongPress={300}>
          <Avatar id={m.authorId} name={name(m.authorId)} size={36} presence={presence} ring={c.well} />
        </Pressable>
      ) : <Avatar id={m.id} name={bot ?? name("")} size={36} presence={presence} ring={c.well} />}
      <View style={{ flex: 1, minWidth: 0 }}>
        {!compact && (
          <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, marginBottom: 3 }}>
            <Text style={{ color: c.text, fontSize: 14, fontWeight: "700", flexShrink: 1 }} numberOfLines={1} onPress={m.authorId ? openAuthor : undefined} onLongPress={handleLongPress} suppressHighlighting>{author}</Text>
            <Text style={{ color: c.muted, fontSize: 12 }}>{timeOf(m.createdAt)}{m.editedAt && !m.deletedAt ? <Text accessibilityRole="button" accessibilityLabel={t("chat.editedA11y")} onPress={() => go("/edit-history", { id: m.id })} style={{ textDecorationLine: "underline" }}>{t("chat.editedTag")}</Text> : null}</Text>
          </View>
        )}
        {pin}
        {content}
        {reactions}
        {thread}
      </View>
    </Pressable>
  );
  if (!onQuote || !canQuoteMobileMessage(m)) return row;
  return (
    <ReanimatedSwipeable
      ref={swipeRef}
      friction={2}
      leftThreshold={48}
      overshootLeft={false}
      dragOffsetFromLeft={20}
      onSwipeableWillOpen={() => {
        swipeRef.current?.close();
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onQuote(m);
      }}
      renderLeftActions={(progress) => <SwipeReplyIcon progress={progress} tint={c.tint} color={c.brandText} />}
    >
      {row}
    </ReanimatedSwipeable>
  );
});

/**
 * The reply arrow behind a message, shown only while it's being swiped. The message row is see-through, so a
 * always-visible arrow showed behind every avatar (QA 2026-12-08 #1).
 */
function SwipeReplyIcon({ progress, tint, color }: { progress: SharedValue<number>; tint: string; color: string }) {
  const style = useAnimatedStyle(() => ({ opacity: interpolate(progress.value, [0, 0.15, 1], [0, 0.4, 1]) }));
  return (
    <Animated.View style={[{ justifyContent: "center", paddingLeft: 16 }, style]}>
      <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: tint, alignItems: "center", justifyContent: "center" }}>
        <Icon name="reply" size={16} color={color} />
      </View>
    </Animated.View>
  );
}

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
  const t = useT();
  return (
    <View accessibilityLabel={t("chat.newMessages")} style={{ flexDirection: "row", alignItems: "center", gap: 10, marginVertical: 10, paddingHorizontal: 14 }}>
      <View style={{ flex: 1, height: 1, backgroundColor: c.danger }} />
      <Text style={{ fontSize: 12, fontWeight: "700", color: c.danger }}>{t("chat.newMessages")}</Text>
    </View>
  );
}

/** "Ananya is typing…" with three dots (design parts.py → typing). */
export function TypingLine({ names }: { names: string[] }) {
  const c = useTheme();
  const t = useT();
  if (!names.length) return null;
  return (
    <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 22, paddingHorizontal: 16 }}>
      <View style={{ flexDirection: "row", gap: 3 }}>{[0, 1, 2].map((i) => <View key={i} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: c.muted, opacity: 0.5 + i * 0.25 }} />)}</View>
      <Text style={{ color: c.text2, fontSize: 12, flexShrink: 1 }} numberOfLines={1}><Text style={{ fontWeight: "600" }}>{names.slice(0, 3).join(", ")}</Text> {t(names.length > 1 ? "chat.areTyping" : "chat.isTyping")}</Text>
    </View>
  );
}

/** Day label for date dividers: Today / Yesterday / Mon, 23 Nov. */
export function dayLabel(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return tr("time.today");
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return tr("time.yesterday");
  return fmtDate(d, { weekday: "short", day: "numeric", month: "short", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });

}
