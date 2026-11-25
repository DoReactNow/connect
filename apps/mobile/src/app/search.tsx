import type { ChatMessagePayload } from "@connect/shared";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, TextInput, View } from "react-native";
import { Icon } from "@/components/icon";
import { MessageHit } from "@/components/chat/message-hit";
import { Chip } from "@/components/kit";
import { Empty, Screen } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { api } from "@/lib/api";
import { useMe, usePeople } from "@/lib/me";
import { useApi } from "@/lib/use-api";

type Conv = { id: string; kind: "channel" | "private" | "dm" | "group"; name: string | null; member_ids: string[] | null };

/**
 * Search messages (same search as the website): words, plus Mentions me / Has a file, optionally inside one chat
 * (opened from a conversation's menu with ?in=<id>&inName=<title>). Tap a result to open its chat or thread.
 */
export default function SearchMessages() {
  const c = useTheme();
  const params = useLocalSearchParams<{ q?: string; in?: string; inName?: string }>();
  const { me } = useMe();
  const people = usePeople();
  const uid = me?.user.id;
  const convs = useApi<{ conversations: Conv[] }>("/api/chat/conversations");
  const [q, setQ] = useState(params.q ?? "");
  const [inId, setInId] = useState(params.in ?? "");
  const [mentions, setMentions] = useState(false);
  const [hasFile, setHasFile] = useState(false);
  const [results, setResults] = useState<ChatMessagePayload[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const seq = useRef(0);
  const active = !!q.trim() || mentions || hasFile;
  const shown = active ? results : null;

  const convName = useMemo(() => {
    const map = new Map((convs.data?.conversations ?? []).map((cv) => [cv.id, cv]));
    return (id: string) => {
      const cv = map.get(id);
      if (!cv) return id === params.in && params.inName ? params.inName : "Chat";
      if (cv.kind === "channel" || cv.kind === "private") return `# ${cv.name}`;
      return (cv.member_ids ?? []).filter((x) => x !== uid).map((x) => people.name(x)).join(", ") || "Note to self";
    };
  }, [convs.data, uid, people, params.in, params.inName]);

  // Search as you type (short pause), or straight away when only a filter is on
  useEffect(() => {
    const text = q.trim();
    if (!text && !mentions && !hasFile) return;
    const n = ++seq.current;
    const t = setTimeout(() => {
      setBusy(true);
      const p = new URLSearchParams();
      if (text) p.set("q", text);
      if (inId) p.set("in", inId);
      if (mentions) p.set("mentions", "me");
      if (hasFile) p.set("has", "file");
      api<{ messages: ChatMessagePayload[] }>(`/api/chat/search?${p.toString()}`)
        .then((r) => n === seq.current && (setResults(r.messages), setErr(null)))
        .catch((e: unknown) => n === seq.current && setErr(e instanceof Error ? e.message : "Search failed"))
        .finally(() => n === seq.current && setBusy(false));
    }, text ? 300 : 0);
    return () => clearTimeout(t);
  }, [q, inId, mentions, hasFile]);

  const open = (m: ChatMessagePayload) => {
    if (m.threadRootId) {
      router.push({ pathname: "/thread/[id]", params: { id: m.threadRootId } });
      return;
    }
    // Searching inside a chat: that chat is the screen underneath, so go back to it instead of opening a second copy
    if (params.in && m.conversationId === params.in && router.canGoBack()) {
      router.back();
      return;
    }
    const cv = convs.data?.conversations.find((x) => x.id === m.conversationId);
    const other = cv?.kind === "dm" ? (cv.member_ids ?? []).find((x) => x !== uid) : undefined;
    router.push({ pathname: "/chat/[id]", params: { id: m.conversationId, title: convName(m.conversationId), ...(other ? { other } : {}) } });
  };
  return (
    <Screen style={{ backgroundColor: c.surface }}>
      <Stack.Screen options={{ headerShown: true, title: "Search messages", headerBackTitle: "Back" }} />
      <View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 44, borderRadius: 12, backgroundColor: c.well, paddingHorizontal: 12 }}>
          <Icon name="search" size={18} color={c.muted} />
          <TextInput autoFocus value={q} onChangeText={setQ} placeholder="Search messages" placeholderTextColor={c.muted} accessibilityLabel="Search messages" returnKeyType="search" autoCorrect={false} style={{ flex: 1, fontSize: 16, color: c.text }} />
          {busy ? <ActivityIndicator size="small" color={c.muted} /> : q ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={8} onPress={() => setQ("")}>
              <Icon name="x" size={18} color={c.muted} />
            </Pressable>
          ) : null}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 10 }} keyboardShouldPersistTaps="handled">
          {params.in ? <Chip label={inId ? `In ${params.inName ?? "this chat"}` : "All chats"} icon={inId ? "chat" : undefined} on={!!inId} onPress={() => setInId(inId ? "" : params.in!)} /> : null}
          <Chip label="Mentions me" icon="at" on={mentions} onPress={() => setMentions((v) => !v)} />
          <Chip label="Has a file" icon="file" on={hasFile} onPress={() => setHasFile((v) => !v)} />
        </ScrollView>
      </View>
      <View style={{ height: 1, backgroundColor: c.border }} />
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: 40 }}>
        {shown?.map((m) => <MessageHit key={m.id} m={m} q={q} chatName={convName(m.conversationId)} onPress={() => open(m)} />)}
        {shown && !shown.length && !busy && <Empty title="No messages found" body="Try other words, or turn a filter off." />}
        {active && err ? <Empty title="Search failed" body={err} /> : null}
        {!shown && !err && <Empty title="Search all your chats" body="Words from a message, a customer's name, a part number…" />}
      </ScrollView>
    </Screen>
  );
}
