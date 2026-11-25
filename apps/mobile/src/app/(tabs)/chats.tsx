import { RealtimeEvent, type ChatMessagePayload } from "@connect/shared";
import { router } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Platform, Pressable, RefreshControl, ScrollView, TextInput, View, type TextInputInstance } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { MessageHit } from "@/components/chat/message-hit";
import { Icon } from "@/components/icon";
import { Avatar, Chip, CountBadge, Fab, IconButton, OrgBadge, SectionLabel } from "@/components/kit";
import { Empty, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { api } from "@/lib/api";
import { useMe, usePeople } from "@/lib/me";
import { usePresence, useRealtime } from "@/lib/realtime";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";
import { useApi } from "@/lib/use-api";
import { fmtTime } from "@/lib/dates";

type Section = { id: string; name: string; position: number };
type Conv = { id: string; kind: "channel" | "private" | "dm" | "group"; name: string | null; section_id?: string | null; unread: number; mentions?: number; muted: boolean; last_body: string | null; last_kind?: string | null; last_author: string | null; last_message_at: string | null; member_ids: string[] | null };
const plain = (b: string | null, name: (id: string) => string) => (b ?? "").replace(/<@([^>]+)>/g, (_, id: string) => `@${name(id)}`).replace(/[*_`~]/g, "").replace(/\s+/g, " ").trim();

function when(iso: string | null) {
  if (!iso) return "";
  // Postgres sends "2026-11-24 11:26:00.123+00"; Hermes needs the ISO "T" form
  const d = new Date(iso.includes("T") ? iso : iso.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00"));
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return fmtTime(d);
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return "Yest.";
  if (now.getTime() - d.getTime() < 6 * 86400000) return d.toLocaleDateString("en-IN", { weekday: "short" });
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

type Filter = "all" | "unread" | "mentions";
type Kind = "all" | "channels" | "dms";
const ANDROID = Platform.OS === "android";

/**
 * Chats (design boards "Mobile · Chats" and "Mobile · Android Chats"): org badge, search, All / Unread / Mentions,
 * Channels + Direct messages, compose button. Android: 64 px header with Search and More (search opens on tap) and a
 * wide "New chat" button.
 */
export default function Chats() {
  const c = useTheme();
  const { me } = useMe();
  const people = usePeople();
  const presenceOf = usePresence();
  const { data, loading, refreshing, reload, refresh, error } = useApi<{ conversations: Conv[]; pinned?: string[]; sections?: Section[] }>("/api/chat/conversations");
  useRealtime(RealtimeEvent.ChatMessage, () => void refresh());
  useRealtime(RealtimeEvent.ChatConversation, () => void refresh());
  useRealtime(RealtimeEvent.ChatRead, () => void refresh());
  const [filter, setFilter] = useState<Filter>("all");
  const [kind, setKind] = useState<Kind>("all");
  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(!ANDROID);
  const search = useRef<TextInputInstance>(null);
  const uid = me?.user.id;
  const title = (cv: Conv) =>
    cv.kind === "channel" || cv.kind === "private" ? cv.name ?? "channel" : (cv.member_ids ?? []).filter((x) => x !== uid).map((x) => people.name(x)).join(", ") || "Note to self";
  const all = data?.conversations ?? [];
  const shown = useMemo(
    () =>
      all.filter((cv) => (filter === "unread" ? cv.unread > 0 : filter === "mentions" ? (cv.mentions ?? 0) > 0 : true) && (!q.trim() || title(cv).toLowerCase().includes(q.trim().toLowerCase()))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [all, filter, q, uid, people.list.length],
  );
  // Typing in Search also finds messages (not just chat names): the first few matches show under the chats
  const [found, setFound] = useState<{ q: string; messages: ChatMessagePayload[] } | null>(null);
  const hitSeq = useRef(0);
  useEffect(() => {
    const text = q.trim();
    const n = ++hitSeq.current;
    if (text.length < 2) return;
    const t = setTimeout(() => {
      api<{ messages: ChatMessagePayload[] }>(`/api/chat/search?q=${encodeURIComponent(text)}`)
        .then((r) => n === hitSeq.current && setFound({ q: text, messages: r.messages }))
        .catch(() => n === hitSeq.current && setFound({ q: text, messages: [] }));
    }, 300);
    return () => clearTimeout(t);
  }, [q]);
  // Only show results for what's in the box now (older results disappear as soon as the words change)
  const hits = found && found.q === q.trim() ? found.messages : null;
  const openHit = (m: ChatMessagePayload) => {
    if (m.threadRootId) return router.push({ pathname: "/thread/[id]", params: { id: m.threadRootId } });
    const cv = all.find((x) => x.id === m.conversationId);
    if (cv) return open(cv);
    router.push({ pathname: "/chat/[id]", params: { id: m.conversationId } });
  };
  const hitChat = (id: string) => {
    const cv = all.find((x) => x.id === id);
    return !cv ? "Chat" : cv.kind === "channel" || cv.kind === "private" ? `# ${cv.name}` : title(cv);
  };
  // Pinned (saved to the account, same as the website) sit above Channels, in the order they were pinned
  const pinnedIds = data?.pinned ?? [];
  const isDm = (cv: Conv) => cv.kind === "dm" || cv.kind === "group";
  const pinned = pinnedIds
    .map((id) => shown.find((cv) => cv.id === id))
    .filter((cv): cv is Conv => !!cv && (kind === "all" || (kind === "dms" ? isDm(cv) : !isDm(cv))));
  // My own sections (website + phone): between Pinned and Channels
  const sections = data?.sections ?? [];
  const known = new Set(sections.map((x) => x.id));
  const bySection = sections.map((sec) => ({ sec, list: shown.filter((cv) => !pinnedIds.includes(cv.id) && cv.section_id === sec.id && (kind === "all" || (kind === "dms" ? isDm(cv) : !isDm(cv)))) }));
  const unpinned = shown.filter((cv) => !pinnedIds.includes(cv.id) && !(cv.section_id && known.has(cv.section_id)));
  const channels = kind === "dms" ? [] : unpinned.filter((cv) => cv.kind === "channel" || cv.kind === "private").sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));
  const dms = kind === "channels" ? [] : unpinned.filter((cv) => cv.kind === "dm" || cv.kind === "group");
  const unreadN = all.filter((cv) => cv.unread > 0).length;
  const mentionN = all.reduce((n, cv) => n + (cv.mentions ?? 0), 0);
  const open = (cv: Conv) => {
    const other = cv.kind === "dm" ? (cv.member_ids ?? []).find((x) => x !== uid) : undefined;
    const isChannel = cv.kind === "channel" || cv.kind === "private";
    router.push({ pathname: "/chat/[id]", params: { id: cv.id, title: isChannel ? `# ${cv.name}` : title(cv), ...(other ? { other } : {}), ...(isChannel && cv.member_ids ? { members: String(cv.member_ids.length) } : {}) } });
  };
  const newDm = () => router.push("/new-chat");
  const filters = () =>
    showSheet("Show", [
      { label: "All conversations", icon: "chat", checked: kind === "all", onPress: () => setKind("all") },
      { label: "Channels", icon: "hash", checked: kind === "channels", onPress: () => setKind("channels") },
      { label: "Direct messages", icon: "users", checked: kind === "dms", onPress: () => setKind("dms") },
      { label: "New message", icon: "compose", onPress: newDm },
      { label: "Search messages", icon: "search", onPress: () => router.push("/search") },
      { label: "Saved messages", icon: "star", onPress: () => router.push("/saved") },
      { label: "Edit sections", icon: "list", onPress: () => router.push("/sections") },
      ...(me?.role === "guest" ? [] : [
        { label: "Browse channels", icon: "hash" as const, onPress: () => router.push("/browse-channels") },
        { label: "New channel", icon: "plus" as const, onPress: () => router.push("/new-channel") },
      ]),
    ]);
  const preview = (cv: Conv) => {
    const body = plain(cv.last_body, people.name);
    if (!body) return cv.last_kind === "card" ? "Task card" : "No messages yet"; // same wording as the website
    const who = cv.last_author ? `${cv.last_author === uid ? "You" : people.name(cv.last_author).split(" ")[0]}: ` : "";
    return `${who}${body}`;
  };

  const fail = (e: unknown) => Alert.alert("Couldn't do that", e instanceof Error ? e.message : "Try again");
  const sectionMenu = (cv: Conv) =>
    showSheet("Move to section", [
      ...sections.map((sec) => ({ label: sec.name, icon: "list" as const, checked: cv.section_id === sec.id, onPress: () => void rpc("chat.setSection", cv.id, cv.section_id === sec.id ? null : sec.id).then(() => refresh()).catch(fail) })),
      ...(cv.section_id ? [{ label: "Back to the usual list", icon: "x" as const, onPress: () => void rpc("chat.setSection", cv.id, null).then(() => refresh()).catch(fail) }] : []),
      { label: "New section…", icon: "plus", onPress: () => router.push({ pathname: "/sections", params: { assign: cv.id } }) },
    ], { subtitle: title(cv) });
  const pinMenu = (cv: Conv) => {
    const on = !pinnedIds.includes(cv.id);
    showSheet(title(cv), [
      { label: "Move to section", icon: "list", hint: cv.section_id ? sections.find((x) => x.id === cv.section_id)?.name : undefined, onPress: () => setTimeout(() => sectionMenu(cv), 350) },
      {
        label: on ? "Pin chat" : "Unpin chat",
        icon: "pin",
        onPress: () => void rpc("chat.pinConversation", cv.id, on).then(() => refresh()).catch((e: unknown) => Alert.alert("Couldn't do that", e instanceof Error ? e.message : "Try again")),
      },
    ]);
  };

  const row = (cv: Conv) => {
    const isChannel = cv.kind === "channel" || cv.kind === "private";
    const bold = cv.unread > 0 && !cv.muted;
    const other = cv.kind === "dm" ? (cv.member_ids ?? []).find((x) => x !== uid) : null;
    return (
      <Pressable key={cv.id} onPress={() => open(cv)} onLongPress={() => pinMenu(cv)} accessibilityRole="button" accessibilityHint="Long-press to pin or move to a section" accessibilityLabel={`${title(cv)}${cv.unread ? `, ${cv.unread} unread` : ""}`}
        style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: pressed ? c.hover : "transparent" })}>
        {isChannel ? (
          <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: c.tint, alignItems: "center", justifyContent: "center" }}>
            <Icon name={cv.kind === "private" ? "lock" : "hash"} size={cv.kind === "private" ? 20 : 22} color={c.brandText} strokeWidth={2} />
          </View>
        ) : (
          <Avatar id={other ?? cv.id} name={title(cv)} size={46} presence={other ? presenceOf(other) : null} />
        )}
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
            <T weight={bold ? "700" : "600"} size={16} numberOfLines={1} style={{ flex: 1 }}>{title(cv)}{cv.muted ? " 🔕" : ""}</T>
            <T size={12} tone={bold && !isChannel ? "brandText" : "muted"} weight={bold ? "700" : "400"}>{when(cv.last_message_at)}</T>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <T size={14} tone={bold ? "text" : "text2"} numberOfLines={1} style={{ flex: 1 }}>{preview(cv)}</T>
            {(cv.mentions ?? 0) > 0 ? <CountBadge n={cv.mentions!} tone="danger" /> : <CountBadge n={cv.muted ? 0 : cv.unread} tone={isChannel ? "muted" : "brand"} />}
          </View>
        </View>
      </Pressable>
    );
  };

  const searchField = (
    <View style={{ paddingHorizontal: 16, paddingBottom: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 42, borderRadius: 12, backgroundColor: c.well, paddingHorizontal: 12 }}>
        <Icon name="search" size={18} color={c.muted} />
        <TextInput ref={search} value={q} onChangeText={setQ} placeholder="Search" placeholderTextColor={c.muted} accessibilityLabel="Search chats" returnKeyType="search" style={{ flex: 1, fontSize: 15, color: c.text, letterSpacing: 0 }} />
        {ANDROID || q ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Close search" hitSlop={8} onPress={() => { setQ(""); if (ANDROID) setSearching(false); }}>
            <Icon name="x" size={18} color={c.muted} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );

  return (
    <Screen style={{ backgroundColor: c.surface }}>
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        {ANDROID ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 64, paddingLeft: 16, paddingRight: 8 }}>
            <OrgBadge name={me?.org.name} size={36} />
            <T size={22} weight="600" style={{ flex: 1, marginLeft: 8 }}>Chats</T>
            <IconButton icon="search" label="Search" size={48} onPress={() => { setSearching(true); setTimeout(() => search.current?.focus(), 60); }} />
            <IconButton icon="more" label="More" size={48} onPress={filters} />
          </View>
        ) : (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10 }}>
            <OrgBadge name={me?.org.name} size={36} />
            <T size={26} weight="700" style={{ flex: 1, fontWeight: "800" }}>Chats</T>
            <IconButton icon="search" label="Search messages" onPress={() => router.push("/search")} />
            <IconButton icon="settings" label="Filters" onPress={filters} color={kind === "all" ? undefined : c.brandText} />
          </View>
        )}
        {searching && searchField}
        <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingBottom: 12 }}>
          <Chip label="All" on={filter === "all"} onPress={() => setFilter("all")} />
          <Chip label="Unread" on={filter === "unread"} onPress={() => setFilter("unread")} count={unreadN} />
          <Chip label="Mentions" on={filter === "mentions"} onPress={() => setFilter("mentions")} count={mentionN} />
        </View>
        <View style={{ height: 1, backgroundColor: c.border }} />
        <ScrollView keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />} contentContainerStyle={{ paddingBottom: 180 }}>
          {pinned.length > 0 && <SectionLabel>Pinned</SectionLabel>}
          {pinned.map(row)}
          {bySection.map(({ sec, list }) => (list.length ? (
            <View key={sec.id}>
              <SectionLabel>{sec.name}</SectionLabel>
              {list.map(row)}
            </View>
          ) : null))}
          {channels.length > 0 && <SectionLabel>Channels</SectionLabel>}
          {channels.map(row)}
          {dms.length > 0 && <SectionLabel>Direct messages</SectionLabel>}
          {dms.map(row)}
          {hits && hits.length > 0 && (
            <View>
              <SectionLabel>Messages</SectionLabel>
              {hits.slice(0, 8).map((m) => <MessageHit key={m.id} m={m} q={q} chatName={hitChat(m.conversationId)} onPress={() => openHit(m)} />)}
            </View>
          )}
          {q.trim() ? (
            <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/search", params: { q: q.trim() } })}
              style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 14, backgroundColor: pressed ? c.hover : "transparent" })}>
              <Icon name="search" size={18} color={c.brandText} />
              <T size={15} tone="brandText" style={{ flex: 1 }} numberOfLines={1}>{hits && hits.length > 8 ? `See all ${hits.length >= 50 ? "50+" : hits.length} messages` : "Search with filters"} for “{q.trim()}”</T>
              <Icon name="right" size={18} color={c.muted} />
            </Pressable>
          ) : null}
          {!loading && !pinned.length && !channels.length && !dms.length && !(q.trim() && hits?.length) && <Empty title={error ? "Couldn't load chats" : filter === "all" && !q && kind === "all" ? "No conversations yet" : "Nothing here"} body={error ?? undefined} />}
        </ScrollView>
        <Fab icon="compose" label={ANDROID ? "New chat" : "New message"} extended={ANDROID} onPress={newDm} />
      </SafeAreaView>
    </Screen>
  );
}
