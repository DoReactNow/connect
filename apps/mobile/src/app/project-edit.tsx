import { Stack, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, ScrollView, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/icon";
import { Avatar, Btn, IconButton } from "@/components/kit";
import { KeyboardLift } from "@/components/keyboard-lift";
import { DetailSkeleton, Empty, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { useT, type TKey } from "@/lib/i18n";
import { useMe, usePeople } from "@/lib/me";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";
import { useApi } from "@/lib/use-api";
import type { ProjectDetail, ProjectField } from "./project/[id]";
import type { ProjectsFeed } from "./projects";

/** The website's 8 project colours (project-dialog.tsx), with names for screen readers. */
const COLORS: [string, TKey][] = [
  ["#5B4FE9", "projects.colours.indigo"], ["#0E64AD", "projects.colours.blue"], ["#15803D", "projects.colours.green"], ["#A14A06", "projects.colours.amber"],
  ["#C42B2B", "projects.colours.red"], ["#7C3AED", "projects.colours.purple"], ["#0891B2", "projects.colours.teal"], ["#64748B", "projects.colours.grey"],
];
const TYPES: [ProjectField["type"], TKey][] = [["text", "projects.ftText"], ["number", "projects.ftNumber"], ["select", "projects.ftChoice"], ["date", "projects.ftDate"]];
/** A custom field while editing: `k` is only for the list; `raw` keeps the choices as typed (commas and all). */
type Draft = ProjectField & { k: string; raw: string };
let seq = 0;

/**
 * New project / Project settings (phone parity B1, 2026-12-09) — the website's project dialog (project-dialog.tsx):
 * name, description, colour, who can see it (organisation / a team / private), members and custom fields.
 * No id = a new project. Opens the project after creating it; goes back after saving changes.
 */
export default function ProjectEdit() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const c = useTheme();
  const tr = useT();
  const insets = useSafeAreaInsets();
  const { me } = useMe();
  const people = usePeople();
  const detail = useApi<ProjectDetail>(id ? `/api/m/projects/${id}` : null, { cache: false });
  const feed = useApi<ProjectsFeed>("/api/m/projects");
  const teams = feed.data?.teams ?? [];
  const [ready, setReady] = useState(!id);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState(COLORS[0]![0]);
  const [visibility, setVisibility] = useState<"org" | "team" | "private">("org");
  const [pickedTeam, setTeamId] = useState("");
  const [pickedMembers, setMemberIds] = useState<string[] | null>(null);
  const [fields, setFields] = useState<Draft[]>([]);
  const [busy, setBusy] = useState(false);
  // Editing: fill the form once from the server's copy (while rendering, so the form never flashes empty)
  if (!ready && detail.data) {
    const { project: p, memberIds: m, fields: f } = detail.data;
    setName(p.name);
    setDescription(p.description ?? "");
    setColor(p.color);
    setVisibility(p.visibility);
    setTeamId(p.teamId ?? "");
    setMemberIds(m);
    setFields((f ?? []).map((x) => ({ ...x, k: `f${seq++}`, raw: (x.options ?? []).join(", ") })));
    setReady(true);
  }
  // A new project starts with you as its member and the first team picked (website project-dialog.tsx)
  const teamId = pickedTeam || teams[0]?.id || "";
  const memberIds = pickedMembers ?? (me ? [me.user.id] : []);

  const headerTitle = id ? tr("projects.settings") : tr("projects.newProject");
  if (id && detail.error && !detail.data) {
    return (
      <Screen>
        <Stack.Screen options={{ headerShown: true, title: headerTitle, headerBackTitle: tr("common.back") }} />
        <Empty title={tr("projects.couldntLoadProject")} body={detail.error} action={{ label: tr("common.tryAgain"), onPress: () => void detail.reload() }} />
      </Screen>
    );
  }
  if (!ready) return <Screen><Stack.Screen options={{ headerShown: true, title: headerTitle, headerBackTitle: tr("common.back") }} /><DetailSkeleton /></Screen>;

  const save = async () => {
    setBusy(true);
    try {
      const r = await rpc<{ id: string }>("project.save", {
        id: id || undefined,
        name,
        description,
        color,
        visibility,
        teamId: visibility === "team" ? teamId || null : null,
        // The server clears the channel link when it isn't sent, so keep the project's own channel
        channelId: detail.data?.project.channelId ?? null,
        memberIds,
        fields: fields
          .filter((f) => f.name.trim())
          .map((f) => ({ id: f.id, name: f.name.trim(), type: f.type, ...(f.type === "select" ? { options: f.raw.split(",").map((o) => o.trim()).filter(Boolean) } : {}) })),
      });
      void feed.refresh();
      if (id) router.back();
      else router.replace(`/project/${r.id}`);
    } catch (e) {
      Alert.alert(tr("projects.couldntSave"), e instanceof Error ? e.message : tr("common.tryAgain"));
      setBusy(false);
    }
  };
  const setField = (k: string, patch: Partial<Draft>) => setFields((fs) => fs.map((f) => (f.k === k ? { ...f, ...patch } : f)));
  const field = { minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, paddingHorizontal: 14, fontSize: 16, color: c.text } as const;
  const heading = (text: string, hint?: string) => (
    <View style={{ gap: 2 }}>
      <T size={14} weight="600">{text}</T>
      {hint ? <T size={12} tone="text2">{hint}</T> : null}
    </View>
  );
  const radio = (v: "org" | "team" | "private", text: string, disabled = false, hint?: string) => {
    const on = visibility === v;
    return (
      <Pressable key={v} accessibilityRole="radio" accessibilityState={{ checked: on, disabled }} disabled={disabled} onPress={() => setVisibility(v)}
        style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 50, paddingHorizontal: 14, paddingVertical: 8, opacity: disabled ? 0.5 : 1, backgroundColor: pressed ? c.hover : "transparent", borderBottomWidth: v === "private" ? 0 : 1, borderBottomColor: c.border })}>
        <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: on ? c.brand : c.border2, alignItems: "center", justifyContent: "center" }}>
          {on ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.brand }} /> : null}
        </View>
        <View style={{ flex: 1 }}>
          <T size={15}>{text}</T>
          {hint ? <T size={12} tone="text2">{hint}</T> : null}
        </View>
      </Pressable>
    );
  };
  const card = { borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, overflow: "hidden" } as const;
  const teamName = teams.find((x) => x.id === teamId)?.name ?? tr("projects.pickTeam");
  const sortedPeople = [...people.list].sort((a, b) => Number(memberIds.includes(b.id)) - Number(memberIds.includes(a.id)) || (a.name || a.email).localeCompare(b.name || b.email));

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: headerTitle, headerBackTitle: tr("common.back") }} />
      <KeyboardLift iosOffset={100}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 20, paddingBottom: insets.bottom + 24 }}>
          <View style={{ gap: 6 }}>
            {heading(tr("projects.name"))}
            <TextInput autoFocus={!id} value={name} onChangeText={setName} placeholder={tr("projects.namePh")} placeholderTextColor={c.muted} accessibilityLabel={tr("projects.name")} maxLength={80} style={field} />
          </View>
          <View style={{ gap: 6 }}>
            <T size={14} weight="600">{tr("projects.description")}<T size={14} tone="muted">{tr("projects.optional")}</T></T>
            <TextInput value={description} onChangeText={setDescription} placeholder={tr("projects.descriptionPh")} placeholderTextColor={c.muted} accessibilityLabel={tr("projects.description")} multiline maxLength={1000}
              style={[field, { paddingTop: 12, paddingBottom: 12, textAlignVertical: "top" }]} />
          </View>
          <View style={{ gap: 10 }}>
            {heading(tr("projects.colour"))}
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
              {COLORS.map(([hex, key]) => {
                const on = color.toLowerCase() === hex.toLowerCase();
                return (
                  <Pressable key={hex} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={tr(key)} onPress={() => setColor(hex)} hitSlop={4}
                    style={{ width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: on ? c.brand : "transparent", alignItems: "center", justifyContent: "center" }}>
                    <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: hex, alignItems: "center", justifyContent: "center" }}>
                      {on ? <Icon name="check" size={16} color="#FFFFFF" strokeWidth={3} /> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
          <View style={{ gap: 8 }}>
            {heading(tr("projects.whoCanSee"))}
            <View accessibilityRole="radiogroup" style={card}>
              {radio("org", tr("projects.visOrg"))}
              {radio("team", tr("projects.visTeam"), !teams.length, !teams.length ? tr("projects.visTeamNone") : undefined)}
              {radio("private", tr("projects.visPrivate"))}
            </View>
            {visibility === "team" && teams.length ? (
              <Pressable accessibilityRole="button" accessibilityLabel={`${tr("projects.team")}: ${teamName}`}
                onPress={() => showSheet(tr("projects.pickTeam"), teams.map((x) => ({ label: x.name, icon: "users" as const, checked: x.id === teamId, onPress: () => setTeamId(x.id) })))}
                style={({ pressed }) => [card, { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 50, paddingHorizontal: 14, backgroundColor: pressed ? c.hover : c.surface }]}>
                <Icon name="users" size={18} color={c.text2} />
                <T size={15} style={{ flex: 1 }}>{tr("projects.team")}</T>
                <T size={15} tone="text2" numberOfLines={1} style={{ maxWidth: "55%" }}>{teamName}</T>
                <Icon name="right" size={16} color={c.muted} />
              </Pressable>
            ) : null}
          </View>
          <View style={{ gap: 8 }}>
            {heading(`${tr("projects.members")} · ${memberIds.length}`, tr("projects.membersHint"))}
            <View style={card}>
              {sortedPeople.map((x, i) => {
                const on = memberIds.includes(x.id);
                return (
                  <Pressable key={x.id} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={x.name || x.email}
                    onPress={() => setMemberIds(on ? memberIds.filter((m) => m !== x.id) : [...memberIds, x.id])}
                    style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingHorizontal: 14, backgroundColor: pressed ? c.hover : "transparent", borderBottomWidth: i === sortedPeople.length - 1 ? 0 : 1, borderBottomColor: c.border })}>
                    <Avatar id={x.id} name={x.name || x.email} size={30} />
                    <T size={15} numberOfLines={1} style={{ flex: 1 }}>{x.id === me?.user.id ? `${x.name} ${tr("profile.youTag")}` : x.name || x.email}</T>
                    <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: on ? 0 : 1.5, borderColor: c.border2, backgroundColor: on ? c.brand : "transparent", alignItems: "center", justifyContent: "center" }}>
                      {on ? <Icon name="check" size={14} color={c.onBrand} strokeWidth={3} /> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
          <View style={{ gap: 8 }}>
            {heading(tr("projects.customFields"), tr("projects.customFieldsHint"))}
            {fields.map((f) => (
              <View key={f.k} style={[card, { padding: 10, gap: 8 }]}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <TextInput value={f.name} onChangeText={(v) => setField(f.k, { name: v })} placeholder={tr("projects.fieldNamePh")} placeholderTextColor={c.muted} accessibilityLabel={tr("projects.fieldName")} maxLength={40}
                    style={[field, { flex: 1, minHeight: 44, fontSize: 15 }]} />
                  <IconButton icon="x" label={tr("projects.removeField")} onPress={() => setFields((fs) => fs.filter((x) => x.k !== f.k))} color={c.danger} />
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel={`${tr("projects.fieldType")}: ${tr(TYPES.find(([t]) => t === f.type)![1])}`}
                  onPress={() => showSheet(tr("projects.fieldType"), TYPES.map(([t, key]) => ({ label: tr(key), checked: f.type === t, onPress: () => setField(f.k, { type: t }) })))}
                  style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 8, height: 40, paddingHorizontal: 12, borderRadius: 10, backgroundColor: pressed ? c.border : c.hover, alignSelf: "flex-start" })}>
                  <T size={14} tone="text2">{tr("projects.fieldType")}:</T>
                  <T size={14} weight="600">{tr(TYPES.find(([t]) => t === f.type)![1])}</T>
                  <Icon name="down" size={14} color={c.text2} />
                </Pressable>
                {f.type === "select" ? (
                  <TextInput value={f.raw} onChangeText={(v) => setField(f.k, { raw: v })} placeholder={tr("projects.choicesPh")} placeholderTextColor={c.muted} accessibilityLabel={tr("projects.choicesPh")}
                    style={[field, { minHeight: 44, fontSize: 15 }]} />
                ) : null}
              </View>
            ))}
            {fields.length < 20 ? (
              <Pressable accessibilityRole="button" onPress={() => setFields((fs) => [...fs, { id: "", name: "", type: "text", k: `f${seq++}`, raw: "" }])} hitSlop={6}
                style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 8, alignSelf: "flex-start" }}>
                <Icon name="plus" size={16} color={c.brandText} />
                <T size={14} weight="600" tone="brandText">{tr("projects.addField")}</T>
              </Pressable>
            ) : null}
          </View>
          <Btn kind="p" height={48} size={16} label={id ? tr("projects.save") : tr("projects.create")} disabled={!name.trim() || (visibility === "team" && !teamId)} busy={busy} onPress={() => void save()} />
        </ScrollView>
      </KeyboardLift>
    </Screen>
  );
}
