import { RealtimeEvent, formatLastMessagePreview, type ChatMessagePayload } from "@connect/shared";
import { router } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Platform, Pressable, RefreshControl, ScrollView, SectionList, TextInput, View, type TextInputInstance } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { MessageHit } from "@/components/chat/message-hit";
import { Icon } from "@/components/icon";
import { Avatar, Chip, CountBadge, Fab, FAB_CLEARANCE, IconButton, OrgBadge, SectionLabel, withPresence } from "@/components/kit";
import { Empty, ListSkeleton, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { api } from "@/lib/api";
import { buildMobileChatSections, type ChatFilter } from "@/lib/chat-list";
import { useCan, useMe, usePeople } from "@/lib/me";
import { usePresence, useRealtime } from "@/lib/realtime";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";
import { useApi } from "@/lib/use-api";
import { deviceTz, fmtListWhen, parseTs } from "@/lib/dates";
import { useDebounced } from "@/lib/debounce";
import { useT } from "@/lib/i18n";

type Section = { id: string; name: string; position: number };
type Conv = { id: string; kind: "channel" | "private" | "dm" | "group"; name: string | null; section_id?: string | null; unread: number; mentions?: number; muted: boolean; last_body: string | null; last_kind?: string | null; last_data?: Record<string, unknown> | null; last_attachments?: { name: string; mime: string }[] | null; last_author: string | null; last_message_at: string | null; member_ids: string[] | null };

/** Row stamp in the account's time zone: "8:06 AM", "Yesterday", "Mon", "24 Nov". */
function when(iso: string | null, tz: string) {
  const d = parseTs(iso);
  return d ? fmtListWhen(d, tz) : "";
}

/** One line of the virtualised list: a chat, a message search hit, or the "Search with filters" row. */
type Item = { type: "conv"; cv: Conv } | { type: "hit"; m: ChatMessagePayload } | { type: "search" };
type ListSection = { key: string; title?: string; data: Item[] };

type Filter = ChatFilter;
const ANDROID = Platform.OS === "android";

/**
 * Chats (design boards "Mobile · Chats" and "Mobile · Android Chats"): org badge, search, All / Unread / Mentions,
 * Channels + Direct messages, compose button. Android: 64 px header with Search and More (search opens on tap) and a
 * wide "New message" button.
 */
export default function Chats() {
  const c = useTheme();
  const { me } = useMe();
  const can = useCan();
  const t = useT();
  const people = usePeople();
  const presenceOf = usePresence();
  const { data, loading, refreshing, reload, refresh, error } = useApi<{ conversations: Conv[]; pinned?: string[]; sections?: Section[] }>("/api/chat/conversations");
  // A burst of live events (new message + read + conversation update) reloads the list once
  const soon = useDebounced(refresh);
  useRealtime(RealtimeEvent.ChatMessage, soon);
  useRealtime(RealtimeEvent.ChatConversation, soon);
  useRealtime(RealtimeEvent.ChatRead, soon);
  const insets = useSafeAreaInsets();
  const tz = deviceTz(); // chat times follow the phone's own clock, not the profile time zone
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(!ANDROID);
  const search = useRef<TextInputInstance>(null);
  const uid = me?.user.id;
  const title = (cv: Conv) =>
    cv.kind === "channel" || cv.kind === "private" ? cv.name ?? t("common.channel") : (cv.member_ids ?? []).filter((x) => x !== uid).map((x) => people.name(x)).join(", ") || t("common.noteToSelf");
  const all = data?.conversations ?? [];
  // Typing in Search also finds messages (not just chat names): the first few matches show under the chats
  const [found, setFound] = useState<{ q: string; messages: ChatMessagePayload[] } | null>(null);
  const hitSeq = useRef(0);
  useEffect(() => {
    const text = q.trim();
    const n = ++hitSeq.current;
    if (text.length < 2) return;
    const timer = setTimeout(() => {
      api<{ messages: ChatMessagePayload[] }>(`/api/chat/search?q=${encodeURIComponent(text)}`)
        .then((r) => n === hitSeq.current && setFound({ q: text, messages: r.messages }))
        .catch(() => n === hitSeq.current && setFound({ q: text, messages: [] }));
    }, 300);
    return () => clearTimeout(timer);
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
    return !cv ? t("chats.chat") : cv.kind === "channel" || cv.kind === "private" ? `# ${cv.name}` : title(cv);
  };
  // Pinned (saved to the account) stay on top, custom sections if any, then channels, groups & DMs in one list:
  // unread, then unread muted, then read, newest first in each (same as the website: @connect/shared/chat-order)
  const pinnedIds = data?.pinned ?? [];
  const sections = data?.sections ?? [];
  const builtSections = useMemo(
    () =>
      buildMobileChatSections({
        conversations: all,
        pinnedIds,
        sections,
        filter,
        query: q,
        titleOf: title,
        pinnedTitle: t("chats.pinned"),
        chatsTitle: t("chats.allChats"),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [all, pinnedIds, sections, filter, q, uid, people.list.length, t],
  );
  const anyChat = builtSections.length > 0;
  const listSections: ListSection[] = [
    ...builtSections.map((s) => ({ key: s.key, title: s.title, data: s.items.map((cv): Item => ({ type: "conv", cv })) })),
    { key: "hits", title: t("chats.messages"), data: (hits ?? []).slice(0, 8).map((m): Item => ({ type: "hit", m })) },
    { key: "search", data: q.trim() ? [{ type: "search" } as Item] : [] },
  ].filter((x) => x.data.length > 0);
  const unreadN = all.filter((cv) => cv.unread > 0).length;
  const mentionN = all.reduce((n, cv) => n + (cv.mentions ?? 0), 0);
  const open = (cv: Conv) => {
    const other = cv.kind === "dm" ? (cv.member_ids ?? []).find((x) => x !== uid) : undefined;
    const isChannel = cv.kind === "channel" || cv.kind === "private";
    router.push({ pathname: "/chat/[id]", params: { id: cv.id, title: isChannel ? `# ${cv.name}` : title(cv), ...(other ? { other } : {}), ...(isChannel && cv.member_ids ? { members: String(cv.member_ids.length) } : {}) } });
  };
  const newDm = () => router.push("/new-chat");
  const filters = () =>
    showSheet(t("chats.show"), [
      { label: t("chats.allConversations"), icon: "chat", checked: filter === "all", onPress: () => setFilter("all") },
      { label: t("chats.channels"), icon: "hash", checked: filter === "channels", onPress: () => setFilter("channels") },
      { label: t("chats.groups"), icon: "users", checked: filter === "groups", onPress: () => setFilter("groups") },
      { label: t("chats.dms"), icon: "chat", checked: filter === "dms", onPress: () => setFilter("dms") },
      { label: t("chats.newMessage"), icon: "compose", onPress: newDm },
      { label: t("chats.searchMessages"), icon: "search", onPress: () => router.push("/search") },
      { label: t("chats.savedMessages"), icon: "star", onPress: () => router.push("/saved") },
      { label: t("chats.scheduledMessages"), icon: "clock", onPress: () => router.push("/scheduled" as never) },
      { label: t("chats.editSections"), icon: "list", onPress: () => router.push("/sections") },
      ...(me?.role === "guest" ? [] : [{ label: t("chats.browseChannels"), icon: "hash" as const, onPress: () => router.push("/browse-channels") }]),
      // Settings → Roles: "Create channels" (2026-12-09)
      ...(can("create_channels") ? [{ label: t("chats.newChannel"), icon: "plus" as const, onPress: () => router.push("/new-channel") }] : []),
    ]);
  const preview = (cv: Conv) => {
    const body = formatLastMessagePreview({
      body: cv.last_body,
      kind: cv.last_kind,
      attachments: cv.last_attachments,
      data: cv.last_data,
      resolveMention: people.name,
      labels: {
        photo: t("chats.photo"),
        photos: t("chats.photos"),
        voice: t("chats.voiceMessage"),
        files: t("chats.filesCount"),
        taskCard: t("chats.taskCard"),
        poll: t("chats.pollCard"),
        forwarded: t("chats.forwardedMessage"),
      },
    });
    if (!body) return t("chats.noMessagesYet");
    // 1-to-1: only my own messages get a prefix ("You: …"); groups and channels say who wrote it
    const who = !cv.last_author ? "" : cv.last_author === uid ? t("chats.youPrefix") : cv.kind === "dm" ? "" : `${people.name(cv.last_author).split(" ")[0]}: `;
    return `${who}${body}`;
  };

  const fail = (e: unknown) => Alert.alert(t("common.couldntDoThat"), e instanceof Error ? e.message : t("common.tryAgain"));
  const sectionMenu = (cv: Conv) =>
    showSheet(t("chats.moveToSection"), [
      ...sections.map((sec) => ({ label: sec.name, icon: "list" as const, checked: cv.section_id === sec.id, onPress: () => void rpc("chat.setSection", cv.id, cv.section_id === sec.id ? null : sec.id).then(() => refresh()).catch(fail) })),
      ...(cv.section_id ? [{ label: t("chats.backToList"), icon: "x" as const, onPress: () => void rpc("chat.setSection", cv.id, null).then(() => refresh()).catch(fail) }] : []),
      { label: t("chats.newSection"), icon: "plus", onPress: () => router.push({ pathname: "/sections", params: { assign: cv.id } }) },
    ], { subtitle: title(cv) });
  const pinMenu = (cv: Conv) => {
    const on = !pinnedIds.includes(cv.id);
    showSheet(title(cv), [
      { label: t("chats.moveToSection"), icon: "list", hint: cv.section_id ? sections.find((x) => x.id === cv.section_id)?.name : undefined, onPress: () => setTimeout(() => sectionMenu(cv), 350) },
      {
        label: on ? t("chats.pinChat") : t("chats.unpinChat"),
        icon: "pin",
        onPress: () => void rpc("chat.pinConversation", cv.id, on).then(() => refresh()).catch(fail),
      },
    ]);
  };

  const row = (cv: Conv) => {
    const isChannel = cv.kind === "channel" || cv.kind === "private";
    const bold = cv.unread > 0 && !cv.muted;
    const other = cv.kind === "dm" ? (cv.member_ids ?? []).find((x) => x !== uid) : null;
    return (
      <Pressable key={cv.id} onPress={() => open(cv)} onLongPress={() => pinMenu(cv)} accessibilityRole="button" accessibilityHint={t("chats.rowHint")}
        accessibilityLabel={`${withPresence(title(cv), other ? presenceOf(other) : null)}${cv.muted ? t("chats.mutedA11y") : ""}${cv.mentions ? `, ${t("common.mentions", { count: cv.mentions })}` : ""}${cv.unread ? `, ${t("common.unread", { count: cv.unread })}` : ""}`}
        style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: pressed ? c.hover : "transparent" })}>
        {isChannel ? (
          <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: c.tint, alignItems: "center", justifyContent: "center" }}>
            <Icon name={cv.kind === "private" ? "lock" : "hash"} size={cv.kind === "private" ? 20 : 22} color={c.brandText} strokeWidth={2} />
          </View>
        ) : cv.kind === "group" ? (
          <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: c.tint, alignItems: "center", justifyContent: "center" }}>
            <Icon name="users" size={20} color={c.brandText} strokeWidth={2} />
          </View>
        ) : (
          <Avatar id={other ?? cv.id} name={title(cv)} size={46} presence={other ? presenceOf(other) : null} />
        )}
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 5 }}>
              <T weight={bold ? "700" : "600"} size={16} numberOfLines={1} style={{ flexShrink: 1 }}>{title(cv)}</T>
              {cv.muted ? <Icon name="belloff" size={14} color={c.muted} strokeWidth={2} /> : null}
            </View>
            <T size={12} tone={bold ? "brandText" : "muted"} weight={bold ? "700" : "400"}>{when(cv.last_message_at, tz)}</T>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <T size={14} tone={bold ? "text" : "text2"} numberOfLines={1} style={{ flex: 1 }}>{preview(cv)}</T>
            {(cv.mentions ?? 0) > 0 ? <CountBadge n={cv.mentions!} tone="danger" /> : <CountBadge n={cv.unread} tone={cv.muted ? "muted" : "brand"} />}
          </View>
        </View>
      </Pressable>
    );
  };

  const searchField = (
    <View style={{ paddingHorizontal: 16, paddingBottom: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 42, borderRadius: 12, backgroundColor: c.well, paddingHorizontal: 12 }}>
        <Icon name="search" size={18} color={c.muted} />
        <TextInput ref={search} value={q} onChangeText={setQ} placeholder={t("chats.searchPlaceholder")} placeholderTextColor={c.muted} accessibilityLabel={t("chats.searchA11y")} returnKeyType="search" style={{ flex: 1, fontSize: 15, color: c.text, letterSpacing: 0 }} />
        {ANDROID || q ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t("chats.closeSearch")} hitSlop={8} onPress={() => { setQ(""); if (ANDROID) setSearching(false); }}>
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
            <T size={22} weight="600" style={{ flex: 1, marginLeft: 8 }}>{t("chats.title")}</T>
            <IconButton icon="search" label={t("common.search")} size={48} onPress={() => { setSearching(true); setTimeout(() => search.current?.focus(), 60); }} />
            <IconButton icon="more" label={t("common.more")} size={48} onPress={filters} />
          </View>
        ) : (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10 }}>
            <OrgBadge name={me?.org.name} size={36} />
            <T size={26} weight="700" style={{ flex: 1, fontWeight: "800" }}>{t("chats.title")}</T>
            <IconButton icon="search" label={t("chats.searchMessages")} onPress={() => router.push("/search")} />
            <IconButton icon="settings" label={t("chats.filters")} onPress={filters} color={filter === "all" ? undefined : c.brandText} />
          </View>
        )}
        {searching && searchField}
        <ScrollView keyboardShouldPersistTaps="handled" horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingBottom: 12 }}>
          <Chip label={t("chats.all")} on={filter === "all"} onPress={() => setFilter("all")} />
          <Chip label={t("chats.unread")} on={filter === "unread"} onPress={() => setFilter("unread")} count={unreadN} />
          <Chip label={t("chats.mentions")} on={filter === "mentions"} onPress={() => setFilter("mentions")} count={mentionN} />
          <Chip label={t("chats.channels")} on={filter === "channels"} onPress={() => setFilter("channels")} />
          <Chip label={t("chats.groups")} on={filter === "groups"} onPress={() => setFilter("groups")} />
          <Chip label={t("chats.dmsShort")} on={filter === "dms"} onPress={() => setFilter("dms")} />
          <Chip label={t("threadsInbox.chip")} icon="thread" on={false} onPress={() => router.push("/threads" as never)} />
        </ScrollView>
        <View style={{ height: 1, backgroundColor: c.border }} />
        <SectionList
          sections={listSections}
          keyExtractor={(it) => (it.type === "conv" ? it.cv.id : it.type === "hit" ? `m:${it.m.id}` : "search")}
          stickySectionHeadersEnabled={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}
          contentContainerStyle={{ paddingBottom: FAB_CLEARANCE + insets.bottom }}
          initialNumToRender={14}
          renderSectionHeader={({ section }) => (section.title ? <SectionLabel>{section.title}</SectionLabel> : null)}
          renderItem={({ item }) =>
            item.type === "conv" ? row(item.cv)
            : item.type === "hit" ? <MessageHit m={item.m} q={q} chatName={hitChat(item.m.conversationId)} onPress={() => openHit(item.m)} />
            : (
              <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/search", params: { q: q.trim() } })}
                style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 14, backgroundColor: pressed ? c.hover : "transparent" })}>
                <Icon name="search" size={18} color={c.brandText} />
                <T size={15} tone="brandText" style={{ flex: 1 }} numberOfLines={1}>{hits && hits.length > 8 ? t("chats.seeAllMessages", { count: hits.length >= 50 ? "50+" : hits.length, q: q.trim() }) : t("chats.searchWithFilters", { q: q.trim() })}</T>
                <Icon name="right" size={18} color={c.muted} />
              </Pressable>
            )}
          ListFooterComponent={
            loading && !data ? <ListSkeleton rows={6} avatar={46} label={t("chats.loadingChats")} />
            : !anyChat && !(q.trim() && hits?.length) ? (
              error && !data ? <Empty title={t("chats.couldntLoadChats")} body={error} action={{ label: t("common.tryAgain"), onPress: () => void reload() }} />
              : <Empty title={filter === "all" && !q ? t("chats.noConversations") : t("common.nothingHere")} />
            ) : undefined
          }
        />
        <Fab icon="compose" label={t("chats.newMessage")}
 extended={ANDROID} onPress={newDm} />
      </SafeAreaView>
    </Screen>
  );
}
