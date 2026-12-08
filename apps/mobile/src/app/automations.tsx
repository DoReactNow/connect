import * as Haptics from "expo-haptics";
import { Stack } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert, RefreshControl, ScrollView, Switch, Text, TextInput, View } from "react-native";
import { Icon } from "@/components/icon";
import { Btn, IconButton, KeyValue, Person, PriorityBadge, ProjectChip, SectionLabel, priorityLabel, taskStatusLabel } from "@/components/kit";
import { KeyboardLift } from "@/components/keyboard-lift";
import { DetailSkeleton, Empty, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { ApiError, api } from "@/lib/api";
import { useMe } from "@/lib/me";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";
import { useT } from "@/lib/i18n";

type Status = "todo" | "in_progress" | "in_review" | "blocked" | "done";
type Priority = "urgent" | "high" | "medium" | "low" | "none";
type NotifyTo = "creator" | "assignees" | "reviewer" | "project_admins" | "team_managers";
/** Same shape as AutomationRule in packages/db/src/schema/tasks.ts. */
type AutomationRule = {
  when: { type: "status_changed"; to: Status } | { type: "created" } | { type: "overdue" } | { type: "assigned" };
  then:
    | { type: "notify"; userIds?: string[]; to?: NotifyTo }
    | { type: "assign"; userId: string }
    | { type: "set_priority"; priority: Priority }
    | { type: "add_watcher"; userId: string }
    | { type: "post_to_channel"; channelId: string };
};
type Rule = { id: string; name: string; projectId: string | null; rule: AutomationRule; enabled: boolean; runs: number };
type Template = { id: string; name: string; projectId: string | null; data: { title: string; checklist?: string[]; requiresReview?: boolean } };
type Feed = { rules: Rule[]; templates: Template[] };

const STATUSES: Status[] = ["todo", "in_progress", "in_review", "blocked", "done"];
const WHEN = [["status_changed", "taskForm.whenStatusOpt"], ["created", "taskForm.whenCreatedOpt"], ["assigned", "taskForm.whenAssignedOpt"], ["overdue", "taskForm.whenOverdueOpt"]] as const;
const THEN = [["notify", "taskForm.thenNotifyOpt"], ["assign", "taskForm.thenAssignOpt"], ["add_watcher", "taskForm.thenWatcherOpt"], ["set_priority", "taskForm.thenPriorityOpt"]] as const;
const WHO = [["reviewer", "taskForm.whoReviewer"], ["creator", "taskForm.whoCreator"], ["assignees", "taskForm.whoAssignees"], ["team_managers", "taskForm.whoTeamManagers"], ["project_admins", "taskForm.whoProjectAdmins"], ["person", "taskForm.whoPerson"]] as const;
type WhenType = (typeof WHEN)[number][0];
type ThenType = (typeof THEN)[number][0];
type Who = (typeof WHO)[number][0];

/**
 * Automations & task templates — phone parity B6 (2026-12-09), same as the website's /tasks/automations
 * (automations-view.tsx + templates-view.tsx): rules in plain English with on/off, runs and delete; "New automation"
 * (When … Then …); templates with delete. Owners, admins and managers only (the feed answers 403 for others).
 */
export default function Automations() {
  const c = useTheme();
  const tr = useT();
  const { meta } = useMe();
  const [data, setData] = useState<Feed | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [noAccess, setNoAccess] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [form, setForm] = useState(false);

  const failed = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.status === 403) setNoAccess(true);
    else setError(e instanceof Error ? e.message : tr("taskForm.couldntLoad"));
  }, [tr]);
  const load = useCallback(async () => {
    try {
      setData(await api<Feed>("/api/m/task-automations"));
      setError(null);
    } catch (e) {
      failed(e);
    }
  }, [failed]);
  useEffect(() => {
    let live = true;
    api<Feed>("/api/m/task-automations")
      .then((d) => live && setData(d))
      .catch((e: unknown) => live && failed(e));
    return () => {
      live = false;
    };
  }, [failed]);
  const reload = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const people = (meta?.people ?? []).filter((p) => p.role !== "guest");
  const nameOf = (id: string) => meta?.people.find((p) => p.id === id)?.name ?? tr("common.someone");
  const projectName = (id: string) => meta?.projects.find((p) => p.id === id)?.name ?? tr("taskForm.aProject");

  // The website's describe(), in the person's language: "When a task moves to In review, notify the reviewer."
  const describe = (r: AutomationRule) => {
    const w = r.when.type === "status_changed" ? tr("taskForm.whenStatus", { status: taskStatusLabel(r.when.to) }) : r.when.type === "created" ? tr("taskForm.whenCreated") : r.when.type === "assigned" ? tr("taskForm.whenAssigned") : tr("taskForm.whenOverdue");
    const t = r.then;
    const th =
      t.type === "notify"
        ? tr("taskForm.thenNotify", { who: t.to ? tr(WHO.find((x) => x[0] === t.to)?.[1] ?? "taskForm.whoAssignees") : (t.userIds ?? []).map(nameOf).join(", ") })
        : t.type === "assign" ? tr("taskForm.thenAssign", { name: nameOf(t.userId) })
        : t.type === "set_priority" ? tr("taskForm.thenPriority", { priority: priorityLabel(t.priority) ?? t.priority })
        : t.type === "add_watcher" ? tr("taskForm.thenWatcher", { name: nameOf(t.userId) })
        : tr("taskForm.thenPost");
    return tr("taskForm.sentence", { when: w, then: th });
  };

  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    try {
      await fn();
      await load();
    } catch (e) {
      Alert.alert(tr("taskForm.couldntSave"), e instanceof Error ? e.message : tr("common.tryAgain"));
    } finally {
      setBusy(null);
    }
  };
  const setEnabled = (r: Rule, enabled: boolean) => {
    // show the change straight away; the reload puts it back if the server said no
    setData((d) => (d ? { ...d, rules: d.rules.map((x) => (x.id === r.id ? { ...x, enabled } : x)) } : d));
    void run(r.id, () => rpc("automation.save", { id: r.id, name: r.name, projectId: r.projectId, rule: r.rule, enabled }));
  };
  const deleteRule = (r: Rule) =>
    Alert.alert(tr("taskForm.deleteAuto", { name: r.name }), tr("taskForm.deleteAutoBody"), [
      { text: tr("common.cancel"), style: "cancel" },
      { text: tr("common.delete"), style: "destructive", onPress: () => void run(r.id, () => rpc("automation.delete", r.id)) },
    ]);
  const deleteTemplate = (tpl: Template) =>
    Alert.alert(tr("taskForm.deleteTpl", { name: tpl.name }), tr("taskForm.deleteTplBody"), [
      { text: tr("common.cancel"), style: "cancel" },
      { text: tr("common.delete"), style: "destructive", onPress: () => void run(tpl.id, () => rpc("template.delete", tpl.id)) },
    ]);

  const header = <Stack.Screen options={{ headerShown: true, title: tr("taskForm.autoTitle") }} />;
  if (noAccess) return <Screen>{header}<Empty title={tr("taskForm.noAccessTitle")} body={tr("taskForm.noAccessBody")} /></Screen>;
  if (!data && error) return <Screen>{header}<Empty title={tr("taskForm.couldntLoad")} body={error} action={{ label: tr("common.tryAgain"), onPress: () => void load() }} /></Screen>;
  if (!data) return <Screen>{header}<DetailSkeleton label={tr("taskForm.loading")} /></Screen>;

  const card = { marginHorizontal: 16, marginBottom: 16, borderRadius: 16, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, overflow: "hidden" } as const;
  return (
    <Screen>
      {header}
      <KeyboardLift iosOffset={100}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 12, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void reload()} />}>
          <SectionLabel>{tr("taskForm.automations")}</SectionLabel>
          <T size={13} tone="text2" style={{ marginHorizontal: 16, marginBottom: 10 }}>{tr("taskForm.autoIntro")}</T>
          <View style={card}>
            {data.rules.map((r, i) => (
              <View key={r.id} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 16, paddingRight: 8, paddingVertical: 12, borderBottomWidth: i === data.rules.length - 1 ? 0 : 1, borderBottomColor: c.border, opacity: busy === r.id ? 0.6 : 1 }}>
                <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                  <Text style={{ color: c.text, fontSize: 15, fontWeight: "700" }} numberOfLines={2}>
                    {r.name}
                    {!r.enabled ? <Text style={{ color: c.muted, fontSize: 12, fontWeight: "600" }}>{`  ${tr("taskForm.paused")}`}</Text> : null}
                  </Text>
                  <T size={13} tone="text2">{describe(r.rule)}</T>
                  <T size={12} tone="muted">{[r.projectId ? tr("taskForm.onlyIn", { project: projectName(r.projectId) }) : tr("taskForm.allProjects"), r.runs ? tr("taskForm.runs", { count: r.runs }) : tr("taskForm.neverRan")].join(" · ")}</T>
                </View>
                <Switch value={r.enabled} onValueChange={(v) => setEnabled(r, v)} disabled={busy === r.id} accessibilityLabel={tr("taskForm.switchA11y", { name: r.name })} trackColor={{ true: c.brand }} />
                <IconButton icon="x" label={tr("taskForm.deleteA11y", { name: r.name })} size={36} color={c.danger} onPress={() => deleteRule(r)} disabled={busy === r.id} />
              </View>
            ))}
            {!data.rules.length && <T size={13} tone="muted" style={{ padding: 16, textAlign: "center" }}>{tr("taskForm.noAutos")}</T>}
          </View>
          {form ? (
            <NewAutomation people={people} nameOf={nameOf} describe={describe} onCancel={() => setForm(false)}
              onSaved={async () => {
                void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                setForm(false);
                await load();
              }} />
          ) : (
            <View style={{ marginHorizontal: 16, marginBottom: 24 }}>
              <Btn icon="plus" label={tr("taskForm.newAuto")} kind="s" height={46} onPress={() => setForm(true)} />
            </View>
          )}

          <SectionLabel>{tr("taskForm.templates")}</SectionLabel>
          <T size={13} tone="text2" style={{ marginHorizontal: 16, marginBottom: 10 }}>{tr("taskForm.templatesIntro")}</T>
          <View style={card}>
            {data.templates.map((tpl, i) => {
              const n = tpl.data.checklist?.length ?? 0;
              const info = [tpl.projectId ? tr("taskForm.inProject", { project: projectName(tpl.projectId) }) : tr("taskForm.anyProject"), n ? tr("taskForm.checklistItems", { count: n }) : null, tpl.data.requiresReview ? tr("taskForm.needsReviewLower") : null].filter(Boolean).join(" · ");
              return (
                <View key={tpl.id} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 16, paddingRight: 8, paddingVertical: 12, borderBottomWidth: i === data.templates.length - 1 ? 0 : 1, borderBottomColor: c.border, opacity: busy === tpl.id ? 0.6 : 1 }}>
                  <Icon name="tasks" size={20} color={c.text2} />
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text style={{ color: c.text, fontSize: 15, fontWeight: "700" }} numberOfLines={2}>{tpl.name}</Text>
                    <T size={12} tone="muted">{info}</T>
                  </View>
                  <IconButton icon="x" label={tr("taskForm.deleteA11y", { name: tpl.name })} size={36} color={c.danger} onPress={() => deleteTemplate(tpl)} disabled={busy === tpl.id} />
                </View>
              );
            })}
            {!data.templates.length && <T size={13} tone="muted" style={{ padding: 16, textAlign: "center" }}>{tr("taskForm.noTemplatesYet")}</T>}
          </View>
        </ScrollView>
      </KeyboardLift>
    </Screen>
  );
}

/** "New automation" panel under the list (website: the New automation box): Name, Where, When, Then, a preview, Save. */
function NewAutomation({ people, nameOf, describe, onCancel, onSaved }: {
  people: { id: string; name: string; email: string }[];
  nameOf: (id: string) => string;
  describe: (r: AutomationRule) => string;
  onCancel: () => void;
  onSaved: () => Promise<void>;
}) {
  const c = useTheme();
  const tr = useT();
  const { meta } = useMe();
  const [name, setName] = useState("");
  const [projectId, setProjectId] = useState<string | null>(null);
  const [when, setWhen] = useState<WhenType>("status_changed");
  const [to, setTo] = useState<Status>("in_review");
  const [then, setThen] = useState<ThenType>("notify");
  const [target, setTarget] = useState<Who>("reviewer");
  const [person, setPerson] = useState(people[0]?.id ?? "");
  const [prio, setPrio] = useState<Priority>("high");
  const [busy, setBusy] = useState(false);

  const build = (): AutomationRule => ({
    when: when === "status_changed" ? { type: "status_changed", to } : { type: when },
    then:
      then === "notify" ? (target === "person" ? { type: "notify", userIds: [person] } : { type: "notify", to: target })
      : then === "assign" ? { type: "assign", userId: person }
      : then === "add_watcher" ? { type: "add_watcher", userId: person }
      : { type: "set_priority", priority: prio },
  });
  const needsPerson = then === "assign" || then === "add_watcher" || (then === "notify" && target === "person");
  const project = projectId ? meta?.projects.find((p) => p.id === projectId) : undefined;
  const sentence = describe(build());

  const pickProject = () =>
    showSheet(tr("taskForm.where"), [
      { label: tr("taskForm.allProjects"), checked: !projectId, onPress: () => setProjectId(null) },
      ...(meta?.projects ?? []).map((p) => ({ label: p.name, icon: "hash" as const, checked: projectId === p.id, onPress: () => setProjectId(p.id) })),
    ]);
  const pickWhen = () => showSheet(tr("taskForm.when"), WHEN.map(([k, l]) => ({ label: tr(l), checked: when === k, onPress: () => setWhen(k) })));
  const pickStatus = () => showSheet(tr("taskForm.status"), STATUSES.map((s) => ({ label: taskStatusLabel(s), checked: to === s, onPress: () => setTo(s) })));
  const pickThen = () => showSheet(tr("taskForm.then"), THEN.map(([k, l]) => ({ label: tr(l), checked: then === k, onPress: () => setThen(k) })));
  const pickWho = () => showSheet(tr("taskForm.whoToNotify"), WHO.map(([k, l]) => ({ label: tr(l), checked: target === k, onPress: () => setTarget(k) })));
  const pickPerson = () => showSheet(tr("taskForm.pickPerson"), people.map((p) => ({ label: p.name || p.email, checked: person === p.id, onPress: () => setPerson(p.id) })));
  const pickPrio = () => showSheet(tr("taskForm.priority"), (["urgent", "high", "medium", "low"] as const).map((p) => ({ label: priorityLabel(p) ?? p, icon: "flag" as const, checked: prio === p, onPress: () => setPrio(p) })));

  const save = async () => {
    if (busy || (needsPerson && !person)) return;
    setBusy(true);
    try {
      // No name: the sentence without "When " (as the website does)
      const fallback = sentence.replace(/^\S+\s/, "").replace(/[.।]$/, "").slice(0, 60);
      await rpc("automation.save", { name: name.trim() || fallback, projectId, rule: build() });
      await onSaved();
    } catch (e) {
      Alert.alert(tr("taskForm.couldntSave"), e instanceof Error ? e.message : tr("common.tryAgain"));
    } finally {
      setBusy(false);
    }
  };

  const value = (s: string) => <Text style={{ color: c.text, fontSize: 14, fontWeight: "600", flexShrink: 1 }}>{s}</Text>;
  return (
    <View style={{ marginHorizontal: 16, marginBottom: 24, borderRadius: 16, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, padding: 16 }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <T size={16} weight="700" style={{ flex: 1 }}>{tr("taskForm.newAuto")}</T>
        <IconButton icon="x" label={tr("common.cancel")} size={34} onPress={onCancel} />
      </View>
      <T size={13} weight="700" tone="text2" style={{ marginTop: 10, marginBottom: 6 }}>{tr("taskForm.name")}</T>
      <TextInput accessibilityLabel={tr("taskForm.name")} value={name} onChangeText={setName} placeholder={tr("taskForm.namePh")} placeholderTextColor={c.muted} maxLength={80}
        style={{ height: 44, borderWidth: 1, borderColor: c.border2, borderRadius: 12, paddingHorizontal: 12, color: c.text, fontSize: 15, backgroundColor: c.surface, letterSpacing: 0 }} />
      <View style={{ marginTop: 6 }}>
        <KeyValue label={tr("taskForm.where")} width={90} onPress={pickProject}>{project ? <ProjectChip name={project.name} color={project.color} /> : value(tr("taskForm.allProjects"))}</KeyValue>
        <KeyValue label={tr("taskForm.when")} width={90} onPress={pickWhen}>{value(tr(WHEN.find((x) => x[0] === when)![1]))}</KeyValue>
        {when === "status_changed" && <KeyValue label={tr("taskForm.status")} width={90} onPress={pickStatus}>{value(taskStatusLabel(to))}</KeyValue>}
        <KeyValue label={tr("taskForm.then")} width={90} onPress={pickThen}>{value(tr(THEN.find((x) => x[0] === then)![1]))}</KeyValue>
        {then === "notify" && <KeyValue label={tr("taskForm.whoToNotify")} width={90} onPress={pickWho}>{value(tr(WHO.find((x) => x[0] === target)![1]))}</KeyValue>}
        {needsPerson && <KeyValue label={tr("taskForm.person")} width={90} onPress={pickPerson}>{person ? <Person id={person} name={nameOf(person)} /> : value(tr("taskForm.pickPerson"))}</KeyValue>}
        {then === "set_priority" && <KeyValue label={tr("taskForm.priority")} width={90} onPress={pickPrio} last><PriorityBadge priority={prio} /></KeyValue>}
      </View>
      {/* Preview of the rule in plain words */}
      <View style={{ marginTop: 12, borderRadius: 10, padding: 10, backgroundColor: c.hover }}>
        <T size={13} tone="text2">{sentence}</T>
      </View>
      <View style={{ marginTop: 12 }}>
        <Btn kind="p" height={46} label={tr("taskForm.saveAuto")} busy={busy} disabled={needsPerson && !person} onPress={() => void save()} />
      </View>
    </View>
  );
}
