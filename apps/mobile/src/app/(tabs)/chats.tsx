import { RealtimeEvent } from "@connect/shared";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Icon } from "@/components/icon";
import { Avatar, Chip, CountBadge, OrgBadge, SectionLabel } from "@/components/kit";
import { Empty, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { useMe, usePeople } from "@/lib/me";
import { usePresence, useRealtime } from "@/lib/realtime";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";
import { useApi } from "@/lib/use-api";

type Conv = { id: string; kind: "channel" | "private" | "dm" | "group"; name: string | null; unread: number; mentions?: number; muted: boolean; last_body: string | null; last_kind?: string | null; last_author: string | null; last_message_at: string | null; member_ids: string[] | null };
const plain = (b: string | null, name: (id: string) => string) => (b ?? "").replace(/<@([^>]+)>/g, (_, id: string) => `@${name(id)}`).replace(/[*_`~]/g, "").replace(/\s+/g, " ").trim();

function when(iso: string | null) {
  if (!iso) return "";
  // Postgres sends "2026-11-24 11:26:00.123+00"; Hermes needs the ISO "T" form
  const d = new Date(iso.includes("T") ? iso : iso.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00"));
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return "Yest.";
  if (now.getTime() - d.getTime() < 6 * 86400000) return d.toLocaleDateString("en-IN", { weekday: "short" });
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

type Filter = "all" | "unread" | "mentions";

/** Chats (design board "Mobile · Chats"): org badge, search, All / Unread / Mentions, Channels + Direct messages, compose button. */
export default function Chats() {
  const c = useTheme();
  const { me } = useMe();
  const people = usePeople();
  const presenceOf = usePresence();
  const { data, loading, refreshing, reload, refresh, error } = useApi<{ conversations: Conv[] }>("/api/chat/conversations");
  useRealtime(RealtimeEvent.ChatMessage, () => void refresh());
  useRealtime(RealtimeEvent.ChatConversation, () => void refresh());
  useRealtime(RealtimeEvent.ChatRead, () => void refresh());
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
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
  const channels = shown.filter((cv) => cv.kind === "channel" || cv.kind === "private").sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));
  const dms = shown.filter((cv) => cv.kind === "dm" || cv.kind === "group");
  const unreadN = all.filter((cv) => cv.unread > 0).length;
  const mentionN = all.reduce((n, cv) => n + (cv.mentions ?? 0), 0);
  const open = (cv: Conv) => {
    const other = cv.kind === "dm" ? (cv.member_ids ?? []).find((x) => x !== uid) : undefined;
    router.push({ pathname: "/chat/[id]", params: { id: cv.id, title: cv.kind === "channel" || cv.kind === "private" ? `# ${cv.name}` : title(cv), ...(other ? { other } : {}) } });
  };
  const newDm = () =>
    showSheet(
      "New message to…",
      people.list.filter((p) => p.id !== uid && p.role !== "guest").map((p) => ({
        label: p.name,
        onPress: () => void rpc<{ id: string }>("chat.openDirect", [p.id]).then((r) => router.push({ pathname: "/chat/[id]", params: { id: r.id, title: p.name, other: p.id } })),
      })),
    );
  const preview = (cv: Conv) => {
    const body = plain(cv.last_body, people.name);
    if (!body) return cv.last_kind === "card" ? "Task card" : "No messages yet"; // same wording as the website
    const who = cv.last_author ? `${cv.last_author === uid ? "You" : people.name(cv.last_author).split(" ")[0]}: ` : "";
    return `${who}${body}`;
  };

  const row = (cv: Conv) => {
    const isChannel = cv.kind === "channel" || cv.kind === "private";
    const bold = cv.unread > 0 && !cv.muted;
    const other = cv.kind === "dm" ? (cv.member_ids ?? []).find((x) => x !== uid) : null;
    return (
      <Pressable key={cv.id} onPress={() => open(cv)} accessibilityRole="button" accessibilityLabel={`${title(cv)}${cv.unread ? `, ${cv.unread} unread` : ""}`}
        style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: pressed ? c.hover : "transparent" })}>
        {isChannel ? (
          <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: c.tint, alignItems: "center", justifyContent: "center" }}>
            <Icon name={cv.kind === "private" ? "lock" : "hash"} size={cv.kind === "private" ? 20 : 22} color={c.brandText} strokeWidth={1.8} />
          </View>
        ) : (
          <Avatar id={other ?? cv.id} name={title(cv)} size={44} presence={other ? presenceOf(other) : null} />
        )}
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
            <T weight="700" size={16} numberOfLines={1} style={{ flex: 1 }}>{title(cv)}{cv.muted ? " 🔕" : ""}</T>
            <T size={12} tone={bold ? "brandText" : "muted"} weight={bold ? "700" : "400"}>{when(cv.last_message_at)}</T>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <T size={14} tone={bold ? "text" : "text2"} numberOfLines={1} style={{ flex: 1 }}>{preview(cv)}</T>
            {(cv.mentions ?? 0) > 0 ? <CountBadge n={cv.mentions!} tone="danger" /> : <CountBadge n={cv.muted ? 0 : cv.unread} />}
          </View>
        </View>
      </Pressable>
    );
  };

  return (
    <Screen style={{ backgroundColor: c.surface }}>
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10 }}>
          <OrgBadge name={me?.org.name} />
          <T size={28} weight="700" style={{ flex: 1 }}>Chats</T>
        </View>
        <View style={{ paddingHorizontal: 16 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 44, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.well, paddingHorizontal: 12 }}>
            <Icon name="search" size={18} color={c.muted} />
            <TextInput value={q} onChangeText={setQ} placeholder="Search" placeholderTextColor={c.muted} accessibilityLabel="Search chats" style={{ flex: 1, fontSize: 16, color: c.text, letterSpacing: 0 }} />
          </View>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 12, marginBottom: 6 }}>
            <Chip label="All" on={filter === "all"} onPress={() => setFilter("all")} />
            <Chip label="Unread" on={filter === "unread"} onPress={() => setFilter("unread")} count={unreadN} />
            <Chip label="Mentions" on={filter === "mentions"} onPress={() => setFilter("mentions")} count={mentionN} />
          </View>
        </View>
        <View style={{ height: 1, backgroundColor: c.border }} />
        <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />} contentContainerStyle={{ paddingBottom: 180 }}>
          {channels.length > 0 && <SectionLabel>Channels</SectionLabel>}
          {channels.map(row)}
          {dms.length > 0 && <SectionLabel>Direct messages</SectionLabel>}
          {dms.map(row)}
          {!loading && !shown.length && <Empty title={error ? "Couldn't load chats" : filter === "all" && !q ? "No conversations yet" : "Nothing here"} body={error ?? undefined} />}
        </ScrollView>
        <Pressable onPress={newDm} accessibilityRole="button" accessibilityLabel="New message"
          style={({ pressed }) => ({ position: "absolute", right: 18, bottom: 104, width: 58, height: 58, borderRadius: 29, backgroundColor: pressed ? c.brandHover : c.brand, alignItems: "center", justifyContent: "center", shadowColor: "#000", shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6 })}>
          <Icon name="compose" size={24} color={c.onBrand} strokeWidth={2} />
        </Pressable>
      </SafeAreaView>
    </Screen>
  );
}
