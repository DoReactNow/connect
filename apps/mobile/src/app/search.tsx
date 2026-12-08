import { Stack, router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, TextInput, View } from "react-native";
import { Icon } from "@/components/icon";
import { MessageHit } from "@/components/chat/message-hit";
import { openAttachment } from "@/components/chat/round2";
import { Chip, SectionLabel } from "@/components/kit";
import { ChannelRow, FileRow, LeadRow, PersonRow, TaskRow, type SearchResults, type SearchType } from "@/components/search/rows";
import { Empty, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { api } from "@/lib/api";
import { useMe, usePeople } from "@/lib/me";
import { openChatAt, requestJump } from "@/lib/open-url";
import { showSheet } from "@/lib/sheet";
import { useApi } from "@/lib/use-api";
import { useT } from "@/lib/i18n";

type Conv = { id: string; kind: "channel" | "private" | "dm" | "group"; name: string | null; member_ids: string[] | null };
type Msg = SearchResults["messages"][number];
type Tab = "all" | SearchType;
type DateRange = "" | "today" | "7d" | "30d";

const ORDER: SearchType[] = ["messages", "tasks", "leads", "files", "people", "channels"]; // website order
const IN_CHAT: SearchType[] = ["messages", "files"];
const DATES: { id: DateRange; key: "searchAll.anyTime" | "searchAll.today" | "searchAll.last7" | "searchAll.last30" }[] = [
  { id: "", key: "searchAll.anyTime" },
  { id: "today", key: "searchAll.today" },
  { id: "7d", key: "searchAll.last7" },
  { id: "30d", key: "searchAll.last30" },
];

/**
 * Search (same search as the website's Search page, GET /api/m/search): messages, files, people, channels, tasks and
 * leads — only the types this person may search — with tabs and counts, plus From / Date / Mentions me / Has a file.
 * Optionally inside one chat (opened from a conversation's menu with ?in=<id>&inName=<title>): messages + files only.
 * Tap a message to open its chat or thread at that message. Phone parity C3 (2026-12-09): everything, not only messages.
 */
export default function SearchMessages() {
  const c = useTheme();
  const t = useT();
  const params = useLocalSearchParams<{ q?: string; in?: string; inName?: string }>();
  const { me } = useMe();
  const people = usePeople();
  const uid = me?.user.id;
  const convs = useApi<{ conversations: Conv[] }>("/api/chat/conversations");
  // Which types I may search (before the first search: an empty query answers with just this)
  const access = useApi<{ types: SearchType[] }>("/api/m/search");
  const [q, setQ] = useState(params.q ?? "");
  const [inId, setInId] = useState(params.in ?? "");
  const [mentions, setMentions] = useState(false);
  const [hasFile, setHasFile] = useState(false);
  const [from, setFrom] = useState("");
  const [date, setDate] = useState<DateRange>("");
  const [tab, setTab] = useState<Tab>("all");
  const [results, setResults] = useState<SearchResults | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const seq = useRef(0);
  const text = q.trim();
  // At least 2 letters, or a filter that picks messages on its own (as the website)
  const active = text.length >= 2 || mentions || hasFile || !!from;
  const shown = active ? results : null;

  const types = useMemo(() => {
    const all: SearchType[] = results?.types ?? access.data?.types ?? ["messages", "files", "people", "channels"];
    return ORDER.filter((x) => all.includes(x) && (!inId || IN_CHAT.includes(x)));
  }, [results?.types, access.data?.types, inId]);
  const current: Tab = tab === "all" || types.includes(tab) ? tab : "all";

  const convName = useMemo(() => {
    const map = new Map((convs.data?.conversations ?? []).map((cv) => [cv.id, cv]));
    return (id: string) => {
      const cv = map.get(id);
      if (!cv) return id === params.in && params.inName ? params.inName : t("chats.chat");
      if (cv.kind === "channel" || cv.kind === "private") return `# ${cv.name}`;
      return (cv.member_ids ?? []).filter((x) => x !== uid).map((x) => people.name(x)).join(", ") || t("common.noteToSelf");
    };
  }, [convs.data, uid, people, params.in, params.inName, t]);

  // Search as you type (short pause), or straight away when only a filter changed
  useEffect(() => {
    if (!active) return;
    const n = ++seq.current;
    const timer = setTimeout(() => {
      setBusy(true);
      const p = new URLSearchParams();
      if (text) p.set("q", text);
      if (inId) p.set("in", inId);
      if (from) p.set("from", from);
      if (date) p.set("date", date);
      if (mentions) p.set("mentions", "me");
      if (hasFile) p.set("has", "file");
      api<SearchResults>(`/api/m/search?${p.toString()}`)
        .then((r) => n === seq.current && (setResults(r), setErr(null)))
        .catch((e: unknown) => n === seq.current && setErr(e instanceof Error ? e.message : t("search.failed")))
        .finally(() => n === seq.current && setBusy(false));
    }, text ? 300 : 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, inId, mentions, hasFile, from, date]);

  const open = (m: Msg) => {
    if (m.threadRootId) {
      router.push({ pathname: "/thread/[id]", params: { id: m.threadRootId } });
      return;
    }
    // Searching inside a chat: that chat is the screen underneath, so go back to it (scrolled to the message)
    // instead of opening a second copy
    if (params.in && m.conversationId === params.in && router.canGoBack() && requestJump({ conversationId: m.conversationId, messageId: m.id, seq: m.seq }, { anyScreen: true })) {
      router.back();
      return;
    }
    const cv = convs.data?.conversations.find((x) => x.id === m.conversationId);
    const other = cv?.kind === "dm" ? (cv.member_ids ?? []).find((x) => x !== uid) : undefined;
    // Opens the chat scrolled to the message, highlighted (seq: the chat loads the page around it straight away)
    openChatAt(m.conversationId, m.id, { title: convName(m.conversationId), ...(other ? { other } : {}) }, m.seq);
  };

  // From (people sheet, Me first) and Date (Any / Today / Last 7 / Last 30 days) — website filters
  const pickFrom = () =>
    showSheet(t("searchAll.from"), [
      { label: t("searchAll.anyone"), checked: !from, onPress: () => setFrom("") },
      ...(uid ? [{ label: t("searchAll.me"), checked: from === uid, onPress: () => setFrom(uid) }] : []),
      ...people.list
        .filter((p) => p.id !== uid)
        .sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email))
        .map((p) => ({ label: p.name || p.email, checked: from === p.id, onPress: () => setFrom(p.id) })),
    ]);
  const pickDate = () => showSheet(t("searchAll.date"), DATES.map((d) => ({ label: t(d.key), checked: date === d.id, onPress: () => setDate(d.id) })));
  const fromLabel = from ? t("searchAll.fromName", { name: from === uid ? t("searchAll.me") : people.name(from) }) : t("searchAll.from");
  const dateKey = date ? DATES.find((d) => d.id === date)?.key : undefined;
  const filtered = !!(from || date || mentions || hasFile);
  const clearFilters = () => {
    setFrom("");
    setDate("");
    setMentions(false);
    setHasFile(false);
  };

  const count = (x: SearchType) => shown?.[x].length ?? 0;
  const total = types.reduce((n, x) => n + count(x), 0);
  const label = (x: Tab) => t(`searchAll.${x}`);
  const placeholder = inId ? t("search.placeholder") : `${t("searchAll.placeholder")}${types.includes("tasks") ? t("searchAll.placeholderTasks") : ""}${types.includes("leads") ? t("searchAll.placeholderLeads") : ""}`;
  const also = types.includes("tasks") ? (types.includes("leads") ? "searchAll.alsoPCTL" : "searchAll.alsoPCT") : types.includes("leads") ? "searchAll.alsoPCL" : "searchAll.alsoPC";
  const nothing = text ? t("searchAll.nothingFor", { q: text }) : t("searchAll.nothing");

  // One type's rows (All: up to 5, then "All N …" switches to that tab)
  const section = (x: SearchType) => {
    if (!shown || !count(x)) return null;
    const cap = current === "all" ? 5 : 100;
    const rows =
      x === "messages" ? shown.messages.slice(0, cap).map((m) => <MessageHit key={m.id} m={m} q={text} chatName={convName(m.conversationId)} onPress={() => open(m)} />)
      : x === "files" ? shown.files.slice(0, cap).map((f) => <FileRow key={f.id} f={f} q={text} who={people.name(f.uploaderId)} where={convName(f.conversationId)} onPress={() => openAttachment(f, shown.files)} />)
      : x === "people" ? shown.people.slice(0, cap).map((p) => <PersonRow key={p.id} p={p} q={text} onPress={() => router.push({ pathname: "/person/[id]" as never, params: { id: p.id, name: p.name } as never })} />)
      : x === "channels" ? shown.channels.slice(0, cap).map((ch) => <ChannelRow key={ch.id} ch={ch} q={text} onPress={() => router.push({ pathname: "/chat/[id]", params: { id: ch.id, title: `# ${ch.name}`, members: String(ch.members) } })} />)
      : x === "tasks" ? shown.tasks.slice(0, cap).map((tk) => <TaskRow key={tk.id} tk={tk} q={text} names={people.name} onPress={() => router.push(`/task/${tk.key}`)} />)
      : shown.leads.slice(0, cap).map((l) => <LeadRow key={l.id} l={l} q={text} onPress={() => router.push(`/lead/${l.id}`)} />);
    return (
      <View key={x}>
        {current === "all" ? <SectionLabel>{label(x)}</SectionLabel> : null}
        {rows}
        {current === "all" && count(x) > cap ? (
          <Pressable accessibilityRole="button" onPress={() => setTab(x)} hitSlop={4} style={{ paddingHorizontal: 16, paddingVertical: 12 }}>
            <T size={14} weight="600" tone="brandText">{t("searchAll.allOf", { count: count(x), type: label(x).toLowerCase() })} →</T>
          </Pressable>
        ) : null}
      </View>
    );
  };

  return (
    <Screen style={{ backgroundColor: c.surface }}>
      <Stack.Screen options={{ headerShown: true, title: t("searchAll.title"), headerBackTitle: t("common.back") }} />
      <View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 44, borderRadius: 12, backgroundColor: c.well, paddingHorizontal: 12 }}>
          <Icon name="search" size={18} color={c.muted} />
          <TextInput autoFocus value={q} onChangeText={setQ} placeholder={placeholder} placeholderTextColor={c.muted} accessibilityLabel={placeholder} returnKeyType="search" autoCorrect={false} style={{ flex: 1, fontSize: 16, color: c.text }} />
          {busy ? <ActivityIndicator size="small" color={c.muted} /> : q ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t("search.clear")} hitSlop={8} onPress={() => setQ("")}>
              <Icon name="x" size={18} color={c.muted} />
            </Pressable>
          ) : null}
        </View>
        {/* Result tabs with counts — only the types I may search */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={t("searchAll.resultTypes")} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
          {(["all", ...types] as Tab[]).map((x) => (
            <Chip key={x} label={label(x)} on={current === x} count={x !== "all" && shown ? count(x) : undefined} onPress={() => setTab(x)} />
          ))}
        </ScrollView>
        {/* Filters */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 10 }} keyboardShouldPersistTaps="handled">
          {params.in ? <Chip label={inId ? t("search.inChat", { name: params.inName ?? t("common.thisChat") }) : t("search.allChats")} icon={inId ? "chat" : undefined} on={!!inId} onPress={() => setInId(inId ? "" : params.in!)} /> : null}
          <Chip label={fromLabel} icon="users" on={!!from} onPress={pickFrom} />
          <Chip label={dateKey ? t(dateKey) : t("searchAll.date")} icon="calendar" on={!!date} onPress={pickDate} />
          <Chip label={t("search.mentionsMe")} icon="at" on={mentions} onPress={() => setMentions((v) => !v)} />
          <Chip label={t("search.hasFile")} icon="file" on={hasFile} onPress={() => setHasFile((v) => !v)} />
        </ScrollView>
      </View>
      <View style={{ height: 1, backgroundColor: c.border }} />
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: 40 }}>
        {shown ? (current === "all" ? types : [current]).map(section) : null}
        {shown && !busy && !err && (!total || (current !== "all" && !count(current))) ? (
          <Empty title={nothing} body={t("search.noResultsBody")} action={filtered ? { label: t("searchAll.clearFilters"), onPress: clearFilters } : undefined} />
        ) : null}
        {active && err ? <Empty title={t("search.failed")} body={err} /> : null}
        {!shown && !err ? (
          inId ? (
            <Empty title={t("searchAll.inChatTitle")} body={t("searchAll.inChatBody", { name: params.inName ?? t("common.thisChat") })} />
          ) : (
            <Empty title={t("search.emptyTitle")} body={`${t("search.emptyBody")}\n${t(also)}`} />
          )
        ) : null}
      </ScrollView>
    </Screen>
  );
}
