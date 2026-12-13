import type { ChatMessagePayload } from "@connect/shared";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, ScrollView, TextInput, View } from "react-native";
import { plainLine } from "@/components/chat/message-text";
import { openAttachment } from "@/components/chat/round2";
import { Icon } from "@/components/icon";
import { Avatar, Btn, Chip, Pill, StatusPill } from "@/components/kit";
import { DetailSkeleton, Empty, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { fmtDateTime } from "@/lib/dates";
import { useT } from "@/lib/i18n";
import { useMe, usePeople } from "@/lib/me";
import { rpc } from "@/lib/rpc";
import { useApi } from "@/lib/use-api";

type Info = {
  id: string;
  kind: "channel" | "private" | "group" | "dm";
  name: string | null;
  topic: string | null;
  isDefault: boolean;
  archived: boolean;
  createdAt: string;
  createdBy: string | null;
  members: { userId: string; role: string }[];
  isMember: boolean;
  canAdmin: boolean;
  canDelete: boolean;
  pinned: ChatMessagePayload[];
};
type FileRow = ChatMessagePayload["attachments"][number] & { createdAt?: string };
type TaskRow = { id: string; key: string; title: string; status: string; completedAt?: string | null };
type Tab = "about" | "pins" | "files" | "tasks";

/**
 * Channel / group info (website: Details panel): name and topic (editable by channel admins), members (add, remove),
 * pinned messages, files and tasks of this chat, archive / leave / delete. Amit 2026-12-09: website/phone parity.
 */
export default function ChatInfo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useTheme();
  const t = useT();
  const { me } = useMe();
  const people = usePeople();
  const [tab, setTab] = useState<Tab>("about");
  const { data, reload, error } = useApi<Info>(`/api/chat/conversations/${id}/info`);
  const files = useApi<{ files: FileRow[] }>(tab === "files" ? `/api/chat/search?in=${id}&has=file` : null);
  const tasks = useApi<{ tasks: TaskRow[] }>(tab === "tasks" ? `/api/tasks?scope=conversation&conversationId=${id}` : null);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [topic, setTopic] = useState("");
  const [busy, setBusy] = useState(false);

  if (error && !data) return <Screen><Stack.Screen options={{ headerShown: true, title: t("chatInfo.title") }} /><Empty title={t("chatInfo.couldntLoad")} body={error} action={{ label: t("common.tryAgain"), onPress: () => void reload() }} /></Screen>;
  if (!data) return <Screen><Stack.Screen options={{ headerShown: true, title: t("chatInfo.title") }} /><DetailSkeleton label={t("chatInfo.title")} /></Screen>;

  const pinned = data.pinned.filter((m) => !m.authorId || !me?.blocked?.includes(m.authorId)); // not from people I blocked
  const isChannel = data.kind === "channel" || data.kind === "private";
  const title = isChannel ? `#${data.name}` : data.name || data.members.filter((m) => m.userId !== me?.user.id).map((m) => people.name(m.userId)).join(", ");
  const act = async (fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true);
    try {
      await fn();
      await reload();
      after?.();
    } catch (e) {
      Alert.alert(t("common.couldntDoThat"), e instanceof Error ? e.message : t("common.tryAgain"));
    } finally {
      setBusy(false);
    }
  };
  const confirm = (title: string, body: string | undefined, label: string, fn: () => void) =>
    Alert.alert(title, body, [{ text: t("common.cancel"), style: "cancel" }, { text: label, style: "destructive", onPress: fn }]);
  const removeMember = (userId: string) =>
    confirm(t("chatInfo.removeAsk", { name: people.name(userId) }), undefined, t("common.remove"), () => void act(() => rpc("chat.removeMember", id, userId)));
  const save = () => void act(() => rpc("chat.updateConversation", id, { ...(name.trim() ? { name } : {}), topic }), () => setEditing(false));
  const startEdit = () => {
    setName(data.name ?? "");
    setTopic(data.topic ?? "");
    setEditing(true);
  };
  const members = [...data.members].sort((a, b) => (a.role === "admin" ? 0 : 1) - (b.role === "admin" ? 0 : 1) || people.name(a.userId).localeCompare(people.name(b.userId)));
  const row = { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: c.border } as const;

  return (
    <Screen style={{ backgroundColor: c.surface }}>
      <Stack.Screen options={{ headerShown: true, title: t("chatInfo.title"), headerBackTitle: t("common.back") }} />
      <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 40, gap: 14 }} keyboardShouldPersistTaps="handled">
        <View style={{ gap: 4 }}>
          <T size={22} weight="700">{title}</T>
          {data.topic ? <T tone="text2">{data.topic}</T> : null}
          <T size={12} tone="muted">{t("chatInfo.created", { when: fmtDateTime(data.createdAt, { day: "numeric", month: "short", year: "numeric" }), who: data.createdBy ? people.name(data.createdBy) : t("common.someone") })}{data.archived ? ` · ${t("chatInfo.archived")}` : ""}</T>
        </View>

        <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
          <Chip label={t("chatInfo.about")} on={tab === "about"} onPress={() => setTab("about")} />
          <Chip label={t("chatInfo.pins")} count={pinned.length || undefined} on={tab === "pins"} onPress={() => setTab("pins")} />
          <Chip label={t("chatInfo.files")} on={tab === "files"} onPress={() => setTab("files")} />
          <Chip label={t("chatInfo.tasks")} on={tab === "tasks"} onPress={() => setTab("tasks")} />
        </View>

        {tab === "about" ? (
          <>
            {data.canAdmin && !editing ? <Btn label={isChannel ? t("chatInfo.editNameTopic") : t("chatInfo.editGroup")} icon="edit" onPress={startEdit} /> : null}
            {editing ? (
              <View style={{ gap: 8 }}>
                <T size={13} weight="700" tone="text2">{t("chatInfo.name")}</T>
                <TextInput value={name} onChangeText={setName} autoCapitalize="none" placeholder={isChannel ? "sales-team" : t("chatInfo.groupNamePh")} placeholderTextColor={c.muted}
                  style={{ height: 44, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: c.border2, color: c.text, fontSize: 15, letterSpacing: 0 }} />
                <T size={13} weight="700" tone="text2">{t("chatInfo.topic")}</T>
                <TextInput value={topic} onChangeText={setTopic} multiline placeholder={t("chatInfo.topicPh")} placeholderTextColor={c.muted}
                  style={{ minHeight: 70, paddingHorizontal: 12, paddingTop: 10, borderRadius: 12, borderWidth: 1, borderColor: c.border2, color: c.text, fontSize: 15, letterSpacing: 0, textAlignVertical: "top" }} />
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Btn label={t("common.cancel")} flex={1} onPress={() => setEditing(false)} />
                  <Btn label={t("common.save")} kind="p" flex={1} busy={busy} onPress={save} />
                </View>
              </View>
            ) : null}

            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <T size={15} weight="700" style={{ flex: 1 }}>{t("chatInfo.members", { count: data.members.length })}</T>
              {data.isMember && data.kind !== "dm" ? (
                <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/add-members" as never, params: { id, title, members: data.members.map((m) => m.userId).join(",") } as never })} hitSlop={8} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Icon name="userplus" size={16} color={c.brandText} />
                  <T size={14} weight="600" tone="brandText">{t("chatInfo.addPeople")}</T>
                </Pressable>
              ) : null}
            </View>
            <View>
              {members.map((m) => (
                <Pressable key={m.userId} accessibilityRole="button" onPress={() => router.push({ pathname: "/person/[id]" as never, params: { id: m.userId, name: people.name(m.userId) } as never })} style={row}>
                  <Avatar id={m.userId} name={people.name(m.userId)} size={36} />
                  <T style={{ flex: 1 }} numberOfLines={1}>{people.name(m.userId)}{m.userId === me?.user.id ? ` (${t("common.you")})` : ""}</T>
                  {m.role === "admin" ? <Pill label={t("chatInfo.admin")} tone="brand" size={11} /> : null}
                  {data.canAdmin && m.userId !== me?.user.id && !data.isDefault && data.kind !== "dm" ? (
                    <Pressable accessibilityRole="button" accessibilityLabel={t("chatInfo.removeAsk", { name: people.name(m.userId) })} onPress={() => removeMember(m.userId)} hitSlop={8}>
                      <T size={13} weight="600" tone="danger">{t("common.remove")}</T>
                    </Pressable>
                  ) : null}
                </Pressable>
              ))}
            </View>

            <View style={{ gap: 8, marginTop: 6 }}>
              {data.isMember && data.kind !== "dm" && !data.isDefault ? (
                <Btn label={t("chatInfo.leave")} kind="danger" onPress={() => confirm(t("chatInfo.leaveAsk"), undefined, t("chatInfo.leave"), () => void act(() => rpc("chat.leave", id), () => router.dismissTo("/(tabs)/chats" as never)))} />
              ) : null}
              {data.canAdmin && isChannel && !data.isDefault ? (
                <Btn label={data.archived ? t("chatInfo.unarchive") : t("chatInfo.archive")} kind="danger"
                  onPress={() => (data.archived ? void act(() => rpc("chat.updateConversation", id, { archived: false })) : confirm(t("chatInfo.archiveAsk"), t("chatInfo.archiveBody"), t("chatInfo.archive"), () => void act(() => rpc("chat.updateConversation", id, { archived: true }))))} />
              ) : null}
              {data.canDelete && !data.isDefault ? (
                <Btn label={t("chatInfo.delete")} kind="danger" onPress={() => confirm(t("chatInfo.deleteAsk", { name: title }), t("chatInfo.deleteBody"), t("common.delete"), () => void act(() => rpc("chat.deleteConversation", id), () => router.dismissTo("/(tabs)/chats" as never)))} />
              ) : null}
            </View>
          </>
        ) : tab === "pins" ? (
          pinned.length ? (
            pinned.map((m) => (
              <Pressable key={m.id} accessibilityRole="button" onPress={() => router.push({ pathname: "/chat/[id]" as never, params: { id, m: m.id, seq: String(m.seq) } as never })} style={[row, { alignItems: "flex-start" }]}>
                <Icon name="pin" size={16} color={c.warning} />
                <View style={{ flex: 1, gap: 2 }}>
                  <T size={13} weight="700">{m.authorId ? people.name(m.authorId) : t("common.someone")} <T size={12} tone="muted">{fmtDateTime(m.createdAt, { day: "numeric", month: "short" })}</T></T>
                  <T tone="text2" numberOfLines={3}>{plainLine(m.body, people.name) || m.attachments.map((a) => a.name).join(", ")}</T>
                </View>
              </Pressable>
            ))
          ) : <T tone="muted">{t("chatInfo.noPins")}</T>
        ) : tab === "files" ? (
          files.data?.files.length ? (
            files.data.files.map((f) => (
              <Pressable key={f.id} accessibilityRole="button" onPress={() => openAttachment(f, files.data!.files)} style={row}>
                <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: c.tint, alignItems: "center", justifyContent: "center" }}><Icon name={f.mime.startsWith("image/") ? "image" : "file"} size={18} color={c.brandText} /></View>
                <View style={{ flex: 1 }}>
                  <T size={14} weight="600" numberOfLines={1}>{f.name}</T>
                  <T size={12} tone="muted">{f.mime.split("/")[1]?.toUpperCase()} · {Math.max(1, Math.round(f.size / 1024))} KB</T>
                </View>
              </Pressable>
            ))
          ) : files.loading ? <DetailSkeleton label={t("chatInfo.files")} /> : <T tone="muted">{t("chatInfo.noFiles")}</T>
        ) : tasks.data?.tasks.length ? (
          tasks.data.tasks.map((tk) => (
            <Pressable key={tk.id} accessibilityRole="button" onPress={() => router.push(`/task/${tk.key}`)} style={row}>
              <T size={12} tone="muted" style={{ fontFamily: "Menlo" }}>{tk.key}</T>
              <T style={{ flex: 1 }} numberOfLines={1}>{tk.title}</T>
              <StatusPill status={tk.status} />
            </Pressable>
          ))
        ) : tasks.loading ? <DetailSkeleton label={t("chatInfo.tasks")} /> : <T tone="muted">{t("chatInfo.noTasks")}</T>}
      </ScrollView>
    </Screen>
  );
}
