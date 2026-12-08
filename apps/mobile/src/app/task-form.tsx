import { parseQuickAdd } from "@connect/db/quickadd";
import * as Haptics from "expo-haptics";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, Switch, Text, TextInput, View } from "react-native";
import { pickScheduleTime } from "@/components/chat/round2";
import { Icon } from "@/components/icon";
import { KeyValue, Person, Pill, PriorityBadge, ProjectChip, priorityLabel } from "@/components/kit";
import { KeyboardLift } from "@/components/keyboard-lift";
import { Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { useCloseOnce } from "@/lib/close-once";
import { fmtDue, partsIn } from "@/lib/dates";
import { useMe } from "@/lib/me";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";
import { useT } from "@/lib/i18n";

type Priority = "urgent" | "high" | "medium" | "low" | "none";
type TemplateData = { title: string; description?: string | null; priority?: Priority; labels?: string[]; checklist?: string[]; requiresReview?: boolean; dueInDays?: number | null };
type Template = { id: string; name: string; projectId: string | null; data: TemplateData };
/** Due as the server takes it ("YYYY-MM-DD" all day or "YYYY-MM-DDTHH:mm", in my time zone) + what we show. */
type Due = { value: string; label: string };

/**
 * Full New task form — phone parity B5 (2026-12-09), same fields as the website's Create task window
 * (create-task-modal.tsx): start from a template, title, description, assignees, project, due, priority, needs review +
 * reviewer, labels, checklist, post the card in the chat (from a message), also save as a template.
 * Opened from the quick-add sheet's "More options" with what was typed there (`text` is parsed the same way).
 */
export default function TaskForm() {
  const params = useLocalSearchParams<{ text?: string; projectId?: string; fromMessageId?: string; desc?: string; checklist?: string }>();
  const c = useTheme();
  const tr = useT();
  const { me, meta } = useMe();
  const tz = me?.timezone ?? "Asia/Kolkata";
  const people = (meta?.people ?? []).filter((p) => p.role !== "guest");
  const nameOf = (id: string) => meta?.people.find((p) => p.id === id)?.name ?? tr("common.someone");
  const close = useCloseOnce();

  // What was typed in the quick-add sheet, understood once: "@Neha #Billing tomorrow !high +gst"
  const [start] = useState(() => {
    const text = params.text?.trim() ?? "";
    const p = text ? parseQuickAdd(text, { people: (meta?.people ?? []).map((x) => ({ id: x.id, name: x.name })), projects: (meta?.projects ?? []).map((x) => ({ id: x.id, name: x.name })), timezone: tz }) : null;
    const due: Due | null = p?.due
      ? { value: p.due.allDay ? partsIn(p.due.at, tz).date : `${partsIn(p.due.at, tz).date}T${partsIn(p.due.at, tz).time}`, label: fmtDue(p.due.at.toISOString(), p.due.allDay, tz) }
      : null;
    return { p, due };
  });
  const [title, setTitle] = useState(start.p?.title ?? "");
  const [description, setDescription] = useState(params.desc ?? "");
  const [assigneeIds, setAssigneeIds] = useState<string[]>(start.p?.assigneeIds.length ? start.p.assigneeIds : me ? [me.user.id] : []);
  const [projectId, setProjectId] = useState<string | null>(params.projectId || start.p?.projectId || null);
  const [due, setDue] = useState<Due | null>(start.due);
  const [priority, setPriority] = useState<Priority>((start.p?.priority as Priority | undefined) ?? "none");
  const [review, setReview] = useState(false);
  const [reviewerId, setReviewerId] = useState<string | null>(null);
  const [labels, setLabels] = useState((start.p?.labels ?? []).join(", "));
  const [checklist, setChecklist] = useState<string[]>(params.checklist ? params.checklist.split("\n").filter((x) => x.trim()) : []);
  const [item, setItem] = useState("");
  const [postCard, setPostCard] = useState(true);
  const [saveTpl, setSaveTpl] = useState(false);
  const [busy, setBusy] = useState(false);
  const [templates, setTemplates] = useState<Template[]>([]);

  useEffect(() => {
    let live = true;
    rpc<Template[]>("template.list")
      .then((l) => live && setTemplates(Array.isArray(l) ? l : []))
      .catch(() => {}); // no templates is fine — the row just says so
    return () => {
      live = false;
    };
  }, []);

  // Same as the website: a template fills title, description, priority, review, checklist and "due in N days"
  const applyTemplate = (tpl: Template) => {
    const d = tpl.data;
    setTitle(d.title);
    setDescription(d.description ?? "");
    setPriority(d.priority ?? "none");
    setReview(Boolean(d.requiresReview));
    setChecklist(d.checklist ?? []);
    if (d.labels?.length) setLabels(d.labels.join(", "));
    if (d.dueInDays != null) {
      const at = new Date(Date.now() + d.dueInDays * 86400000);
      setDue({ value: partsIn(at, tz).date, label: fmtDue(at.toISOString(), true, tz) });
    }
  };
  const pickTemplate = () =>
    showSheet(
      tr("taskForm.templatePick"),
      templates.map((tpl) => ({ label: tpl.name, icon: "tasks" as const, onPress: () => applyTemplate(tpl) })),
    );
  const pickAssignees = () =>
    showSheet(
      tr("taskForm.assigneesPick"),
      people.map((p) => ({
        label: me?.user.id === p.id ? `${p.name} · ${tr("taskForm.me")}` : p.name || p.email,
        checked: assigneeIds.includes(p.id),
        onPress: () => setAssigneeIds((l) => (l.includes(p.id) ? l.filter((x) => x !== p.id) : [...l, p.id])),
      })),
    );
  const pickProject = () =>
    showSheet(tr("taskForm.project"), [
      { label: tr("taskForm.noProject"), checked: !projectId, onPress: () => setProjectId(null) },
      ...(meta?.projects ?? []).map((p) => ({ label: p.name, icon: "hash" as const, checked: projectId === p.id, onPress: () => setProjectId(p.id) })),
    ]);
  const pickDue = () => {
    const open = () => pickScheduleTime((w, label) => setDue({ value: w.replace(/^local:/, ""), label }), tr("taskForm.due"), { action: tr("taskForm.due"), allDay: true, initial: due ? `local:${due.value}` : null });
    if (!due) return open();
    showSheet(tr("taskForm.due"), [
      { label: tr("task.setDate"), icon: "calendar", onPress: open },
      { label: tr("taskForm.clearDue"), icon: "x", onPress: () => setDue(null) },
    ]);
  };
  const pickPriority = () =>
    showSheet(tr("taskForm.priority"), [
      ...(["urgent", "high", "medium", "low"] as const).map((p) => ({ label: priorityLabel(p) ?? p, icon: "flag" as const, checked: priority === p, onPress: () => setPriority(p) })),
      { label: tr("taskForm.noPriority"), checked: priority === "none", onPress: () => setPriority("none") },
    ]);
  const pickReviewer = () =>
    showSheet(tr("taskForm.reviewer"), [
      { label: tr("taskForm.reviewerAny"), checked: !reviewerId, onPress: () => setReviewerId(null) },
      ...people.map((p) => ({ label: p.name || p.email, checked: reviewerId === p.id, onPress: () => setReviewerId(p.id) })),
    ]);
  const addItem = () => {
    if (!item.trim()) return;
    setChecklist((l) => [...l, item.trim()]);
    setItem("");
  };

  const create = async () => {
    if (busy) return;
    const name = title.trim();
    if (!name) return Alert.alert(tr("taskForm.needTitle"));
    setBusy(true);
    try {
      const labelList = labels.split(",").map((x) => x.trim().replace(/^\+/, "")).filter(Boolean);
      const items = checklist.map((x) => x.trim()).filter(Boolean);
      const r = await rpc<{ id: string; key: string }>("task.create", {
        title: name,
        description: description.trim() || null,
        projectId: projectId || null,
        assigneeIds,
        priority,
        due: due?.value ?? null,
        dueTz: tz,
        requiresReview: review,
        reviewerId: review ? reviewerId : null,
        labels: labelList,
        checklist: items,
        ...(params.fromMessageId ? { fromMessageId: params.fromMessageId, postCard } : {}),
      });
      // Like the website: the template keeps the task's title, description, priority, review and checklist
      if (saveTpl) {
        await rpc("template.save", { name, projectId: projectId || null, data: { title: name, description: description.trim() || null, priority, requiresReview: review, checklist: items, ...(labelList.length ? { labels: labelList } : {}) } }).catch(() => {});
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      close();
      if (r?.key) setTimeout(() => router.push(`/task/${r.key}`), 300);
    } catch (e) {
      Alert.alert(tr("taskForm.couldntCreate"), e instanceof Error ? e.message : tr("common.tryAgain"));
    } finally {
      setBusy(false);
    }
  };

  const project = projectId ? meta?.projects.find((p) => p.id === projectId) : undefined;
  const input = { borderWidth: 1, borderColor: c.border2, borderRadius: 12, backgroundColor: c.surface, color: c.text, fontSize: 16, paddingHorizontal: 14, letterSpacing: 0 } as const;
  const label = (s: string) => <T size={13} weight="700" tone="text2" style={{ marginTop: 18, marginBottom: 6 }}>{s}</T>;
  const toggle = (text: string, value: boolean, set: (v: boolean) => void, hint?: string) => (
    // the whole row toggles; screen readers get the Switch itself (one control, with its name)
    <Pressable accessible={false} onPress={() => set(!value)} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, minHeight: 48 }}>
      <View style={{ flex: 1 }}>
        <T size={15}>{text}</T>
        {hint ? <T size={12} tone="text2">{hint}</T> : null}
      </View>
      <Switch value={value} onValueChange={set} accessibilityLabel={text} trackColor={{ true: c.brand }} />
    </Pressable>
  );

  return (
    <Screen style={{ backgroundColor: c.surface }}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: tr("taskForm.title"),
          headerLeft: () => (
            <Pressable accessibilityRole="button" accessibilityLabel={tr("common.cancel")} onPress={close} hitSlop={10} style={{ paddingHorizontal: 4, paddingVertical: 6 }}>
              <Text style={{ color: c.text2, fontSize: 16 }}>{tr("common.cancel")}</Text>
            </Pressable>
          ),
          headerRight: () => (
            <Pressable accessibilityRole="button" accessibilityLabel={tr("taskForm.createA11y")} accessibilityState={{ disabled: busy || !title.trim(), busy }} disabled={busy || !title.trim()} onPress={() => void create()} hitSlop={10} style={{ paddingHorizontal: 4, paddingVertical: 6, opacity: busy || !title.trim() ? 0.5 : 1 }}>
              <Text style={{ color: c.brandText, fontSize: 16, fontWeight: "700" }}>{tr("taskForm.create")}</Text>
            </Pressable>
          ),
        }}
      />
      <KeyboardLift iosOffset={100}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 4, paddingBottom: 40 }}>
          {templates.length > 0 && (
            <Pressable accessibilityRole="button" onPress={pickTemplate} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 12, paddingHorizontal: 14, height: 46, borderRadius: 12, backgroundColor: pressed ? c.hover : c.tint })}>
              <Icon name="tasks" size={18} color={c.brandText} />
              <Text style={{ flex: 1, color: c.brandText, fontSize: 15, fontWeight: "700" }}>{tr("taskForm.template")}</Text>
              <Icon name="down" size={16} color={c.brandText} />
            </Pressable>
          )}
          {label(tr("taskForm.fieldTitle"))}
          <TextInput accessibilityLabel={tr("taskForm.fieldTitle")} value={title} onChangeText={setTitle} placeholder={tr("taskForm.titlePh")} placeholderTextColor={c.muted} autoFocus={!title} maxLength={200} style={[input, { height: 48 }]} />
          {label(tr("taskForm.description"))}
          <TextInput accessibilityLabel={tr("taskForm.description")} value={description} onChangeText={setDescription} placeholder={tr("taskForm.descriptionPh")} placeholderTextColor={c.muted} multiline textAlignVertical="top" style={[input, { minHeight: 96, maxHeight: 220, paddingTop: 12, paddingBottom: 12, lineHeight: 22 }]} />

          <View style={{ marginTop: 14 }}>
            <KeyValue label={tr("taskForm.assignees")} onPress={pickAssignees}>
              {assigneeIds.length ? assigneeIds.map((id) => <Person key={id} id={id} name={nameOf(id)} />) : <T size={14} tone="muted">{tr("task.nobody")}</T>}
            </KeyValue>
            <KeyValue label={tr("taskForm.project")} onPress={pickProject}>
              {project ? <ProjectChip name={project.name} color={project.color} /> : <T size={14} tone="muted">{tr("taskForm.noProject")}</T>}
            </KeyValue>
            <KeyValue label={tr("taskForm.due")} onPress={pickDue}>
              {due ? <Pill icon="calendar" tone="warning" label={due.label} /> : <T size={14} tone="muted">{tr("taskForm.noDue")}</T>}
            </KeyValue>
            <KeyValue label={tr("taskForm.priority")} onPress={pickPriority}>
              {priority !== "none" ? <PriorityBadge priority={priority} /> : <T size={14} tone="muted">{tr("taskForm.noPriority")}</T>}
            </KeyValue>
            {toggle(tr("taskForm.needsReview"), review, setReview, tr("taskForm.needsReviewHint"))}
            {review && (
              <KeyValue label={tr("taskForm.reviewer")} onPress={pickReviewer}>
                {reviewerId ? <Person id={reviewerId} name={nameOf(reviewerId)} /> : <T size={14} tone="muted">{tr("taskForm.reviewerAny")}</T>}
              </KeyValue>
            )}
          </View>

          {label(tr("taskForm.labels"))}
          <TextInput accessibilityLabel={tr("taskForm.labels")} value={labels} onChangeText={setLabels} placeholder={tr("taskForm.labelsPh")} placeholderTextColor={c.muted} autoCapitalize="none" style={[input, { height: 46 }]} />

          {label(tr("taskForm.checklist"))}
          <View style={{ gap: 6 }}>
            {checklist.map((x, i) => (
              <View key={`${i}-${x}`} style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 36 }}>
                <View style={{ width: 18, height: 18, borderRadius: 5, borderWidth: 1.5, borderColor: c.border2 }} />
                <Text style={{ flex: 1, color: c.text, fontSize: 15 }}>{x}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel={tr("taskForm.removeItem", { name: x })} hitSlop={10} onPress={() => setChecklist((l) => l.filter((_, j) => j !== i))}>
                  <Icon name="x" size={16} color={c.muted} />
                </Pressable>
              </View>
            ))}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Pressable accessibilityRole="button" accessibilityLabel={tr("taskForm.addItem")} hitSlop={8} onPress={addItem}>
                <Icon name="plus" size={18} color={item.trim() ? c.brandText : c.muted} />
              </Pressable>
              <TextInput accessibilityLabel={tr("taskForm.addItemPh")} value={item} onChangeText={setItem} placeholder={tr("taskForm.addItemPh")} placeholderTextColor={c.muted} returnKeyType="done" submitBehavior="submit" onSubmitEditing={addItem}
                style={{ flex: 1, height: 40, color: c.text, fontSize: 15, letterSpacing: 0 }} />
            </View>
          </View>

          <View style={{ marginTop: 14, borderTopWidth: 1, borderTopColor: c.border }}>
            {params.fromMessageId ? toggle(tr("taskForm.postCard"), postCard, setPostCard) : null}
            {toggle(tr("taskForm.saveTemplate"), saveTpl, setSaveTpl, tr("taskForm.saveTemplateHint"))}
          </View>
        </ScrollView>
      </KeyboardLift>
    </Screen>
  );
}
