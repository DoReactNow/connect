import { parseQuickAdd } from "@connect/db/quickadd";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Icon } from "@/components/icon";
import { Btn, IconButton, Person, Pill, PriorityBadge, ProjectChip, priorityLabel } from "@/components/kit";
import { SheetFrame } from "@/components/sheet-frame";
import { useTheme } from "@/hooks/use-theme";
import { useCloseOnce } from "@/lib/close-once";
import { fmtDue, partsIn } from "@/lib/dates";
import { useMe } from "@/lib/me";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";
import { useT } from "@/lib/i18n";

// Words the quick-add parser understands, highlighted as you type (design MQuickAdd: @Neha #Billing in brand, "Fri 5pm" in amber).
const TOKEN = /(@[\p{L}][\p{L}\p{N}.'-]*|#[\p{L}\p{N}_-]+|![a-z0-9]+|\+[\p{L}\p{N}_-]{2,30}|\b(?:today|tonight|eod|tomorrow|tmrw|tmr|next week|in \d{1,3} (?:days?|weeks?)|(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(?:day|nesday|rsday|urday)?|\d{1,2} ?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*|\d{1,2}(?::\d{2})? ?(?:am|pm)|\d{1,2}:\d{2}|\d{1,2}\/\d{1,2})\b)/giu;

/**
 * New task sheet (design MQuickAdd): one line with highlighted @person #project !priority and dates, chips showing
 * what was understood, Due / Priority / Assignee / Checklist pickers, and "Add task". From the chat attach sheet it
 * also posts the task card into that conversation.
 */
export default function NewTask() {
  // From a message's "Create task": the text and author come in ready to edit (website opens a form too)
  const { conversationId, fromMessageId, prefill, desc } = useLocalSearchParams<{ conversationId?: string; fromMessageId?: string; prefill?: string; desc?: string }>();
  const c = useTheme();
  const tr = useT();
  const { me, meta } = useMe();
  const tz = me?.timezone ?? "Asia/Kolkata";
  const [text, setText] = useState(prefill ?? "");
  const [checklist, setChecklist] = useState<string[] | null>(null);
  const [item, setItem] = useState("");
  const [busy, setBusy] = useState(false);
  const parsed = useMemo(
    () => (text.trim() ? parseQuickAdd(text, { people: (meta?.people ?? []).map((p) => ({ id: p.id, name: p.name })), projects: (meta?.projects ?? []).map((p) => ({ id: p.id, name: p.name })), timezone: tz }) : null),
    [text, meta, tz],
  );
  const close = useCloseOnce();
  const append = (s: string, strip?: RegExp) => setText((t) => `${(strip ? t.replace(strip, " ") : t).replace(/\s+$/, "")} ${s} `.replace(/^\s+/, ""));
  const pickDue = () =>
    showSheet(tr("task.due"), [
      { label: tr("time.today"), icon: "calendar", onPress: () => append("today") },
      { label: tr("time.tomorrow"), icon: "calendar", onPress: () => append("tomorrow") },
      { label: tr("task.tomorrow10"), icon: "clock", onPress: () => append("tomorrow 10am") },
      { label: tr("task.nextWeek"), icon: "calendar", onPress: () => append("next week") },
    ]);
  const pickPriority = () =>
    showSheet(tr("task.priority"), (["urgent", "high", "medium", "low"] as const).map((p) => ({ label: priorityLabel(p) ?? p, icon: "flag" as const, checked: parsed?.priority === p, onPress: () => append(`!${p}`, /(^|\s)!(urgent|high|medium|med|low|p[1-4])\b/gi) })));
  const pickAssignee = () =>
    showSheet(tr("task.assignTo"), (meta?.people ?? []).filter((p) => p.role !== "guest").map((p) => ({
      label: p.name,
      checked: parsed?.assigneeIds.includes(p.id),
      onPress: () => append(`@${p.name.split(/\s+/).length <= 2 ? p.name : p.name.split(/\s+/)[0]}`),
    })));
  const add = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      if (fromMessageId && parsed) {
        const due = parsed.due ? (parsed.due.allDay ? partsIn(parsed.due.at, tz).date : `${partsIn(parsed.due.at, tz).date}T${partsIn(parsed.due.at, tz).time}`) : undefined;
        const r = await rpc<{ id: string; key: string }>("task.create", {
          title: parsed.title,
          description: desc || undefined,
          assigneeIds: parsed.assigneeIds.length ? parsed.assigneeIds : me ? [me.user.id] : [],
          projectId: parsed.projectId,
          priority: parsed.priority ?? "none",
          labels: parsed.labels,
          ...(due ? { due, dueTz: tz } : {}),
          checklist: (checklist ?? []).map((x) => x.trim()).filter(Boolean),
          fromMessageId,
          postCard: true,
        });
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        close();
        if (r?.key) setTimeout(() => router.push(`/task/${r.key}`), 300);
        return;
      }
      const r = await rpc<{ id: string; key: string }>("task.quickAdd", text, { assignToMe: true, ...(conversationId ? { conversationId } : {}) });
      for (const x of checklist ?? []) if (x.trim()) await rpc("task.checklist", r.id, { add: x.trim() });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      close();
    } catch (e) {
      Alert.alert(tr("task.couldntAdd"), e instanceof Error ? e.message : tr("common.tryAgain"));
    } finally {
      setBusy(false);
    }
  };
  const tokens = text.split(TOKEN);
  const project = (name: string) => meta?.projects.find((p) => p.name === name);
  return (
    <SheetFrame title={tr("task.newTask")} onClose={close} keyboard>
      <ScrollView keyboardShouldPersistTaps="handled" style={{ paddingHorizontal: 20, flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ paddingBottom: 4 }}>
        <View style={{ borderRadius: 17, padding: 3, backgroundColor: c.tint }}>
          <TextInput
            accessibilityLabel={tr("task.inputA11y")}
            autoFocus
            multiline
            onChangeText={setText}
            placeholder={tr("task.inputPh")}
            placeholderTextColor={c.muted}
            onSubmitEditing={() => void add()}
            submitBehavior="submit"
            returnKeyType="done"
            style={{ minHeight: 52, maxHeight: 140, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 12, borderRadius: 14, borderWidth: 1, borderColor: c.brand, backgroundColor: c.surface, color: c.text, fontSize: 16, lineHeight: 24, letterSpacing: 0 }}
          >
            {tokens.map((p, i) => {
              if (!p) return null;
              if (i % 2 === 0) return <Text key={i}>{p}</Text>;
              const date = !/^[@#!+]/.test(p);
              return <Text key={i} style={{ color: date ? c.warning : c.brandText, backgroundColor: date ? c.warnTint : c.tint, fontWeight: "700" }}>{p}</Text>;
            })}
          </TextInput>
        </View>
        {parsed && parsed.chips.length > 0 && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 12 }}>
            {parsed.assigneeIds.map((id) => <Person key={id} id={id} name={meta?.people.find((p) => p.id === id)?.name ?? tr("common.someone")} size={22} />)}
            {parsed.chips.filter((x) => x.kind === "project").map((x) => <ProjectChip key={x.text} name={x.text} color={project(x.text)?.color} />)}
            {parsed.due ? <Pill icon="calendar" tone="warning" label={fmtDue(parsed.due.at.toISOString(), parsed.due.allDay, tz)} /> : null}
            {parsed.priority ? <PriorityBadge priority={parsed.priority} /> : null}
            {parsed.labels.map((l) => <Pill key={l} label={`+${l}`} tone="brand" />)}
          </View>
        )}
        <Text style={{ marginTop: 12, fontSize: 13, color: c.muted, lineHeight: 18 }}>
          {tr("task.tipStart")}<Text style={{ fontWeight: "700" }}>@</Text>{tr("task.tipAssign")}<Text style={{ fontWeight: "700" }}>#</Text>{tr("task.tipProject")}<Text style={{ fontWeight: "700" }}>!high</Text>{tr("task.tipPriority")}
        </Text>
        {checklist && (
          <View style={{ marginTop: 12, gap: 6 }}>
            {checklist.map((x, i) => (
              <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <View style={{ width: 18, height: 18, borderRadius: 5, borderWidth: 1.5, borderColor: c.border2 }} />
                <Text style={{ flex: 1, color: c.text, fontSize: 15 }}>{x}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel={tr("task.removeItem", { name: x })} hitSlop={8} onPress={() => setChecklist((l) => l!.filter((_, j) => j !== i))}><Icon name="x" size={16} color={c.muted} /></Pressable>
              </View>
            ))}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Icon name="plus" size={18} color={c.muted} />
              <TextInput accessibilityLabel={tr("task.addChecklistItem")} value={item} onChangeText={setItem} placeholder={tr("task.addItem")} placeholderTextColor={c.muted} returnKeyType="done" submitBehavior="submit"
                onSubmitEditing={() => { if (item.trim()) { setChecklist((l) => [...(l ?? []), item.trim()]); setItem(""); } }}
                style={{ flex: 1, height: 38, color: c.text, fontSize: 15, letterSpacing: 0 }} />
            </View>
          </View>
        )}
      </ScrollView>
      {/* Pickers + Add task stay pinned under the text, never scrolled out of view */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 12, paddingHorizontal: 20 }}>
        <IconButton icon="calendar" label={tr("task.dueDate")} size={42} filled="hover" onPress={pickDue} />
        <IconButton icon="flag" label={tr("task.priority")} size={42} filled="hover" onPress={pickPriority} />
        <IconButton icon="users" label={tr("task.assignee")} size={42} filled="hover" onPress={pickAssignee} />
        <IconButton icon="list" label={tr("task.checklistBtn")} size={42} filled={checklist ? undefined : "hover"} color={checklist ? c.brandText : undefined} onPress={() => setChecklist((l) => l ?? [])} />
        <View style={{ flex: 1 }} />
        <Btn label={tr("task.addTask")} kind="p" height={42}
 size={15} busy={busy} disabled={!parsed?.title} onPress={() => void add()} />
      </View>
    </SheetFrame>
  );
}
