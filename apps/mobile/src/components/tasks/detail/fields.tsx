import { router } from "expo-router";
import { Alert, Pressable, View } from "react-native";
import { pickScheduleTime } from "@/components/chat/round2";
import { Icon } from "@/components/icon";
import { KeyValue, Pill } from "@/components/kit";
import { T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { dayKey, fmtDate } from "@/lib/dates";
import { useT } from "@/lib/i18n";
import { rpc } from "@/lib/rpc";
import { showSheet, type SheetItem } from "@/lib/sheet";
import { dayToDate, fmtMinutes, parseMinutes, type CustomField, type DetailExtras, type Freq, type LinkedTask } from "./shared";

/** The screen's bottom edit bar, borrowed for a typed value (task number, custom time, a custom field). */
export type PromptOpts = { placeholder: string; initial?: string; allowEmpty?: boolean; numeric?: boolean; save: (v: string) => Promise<unknown> };

type TaskBits = { id: string; key: string; dueAt: string | null; dueTz: string | null; startAt: string | null };

const FREQS: (Freq | null)[] = [null, "daily", "weekdays", "weekly", "monthly"];
const FREQ_KEY = { daily: "taskExtras.repeatDaily", weekdays: "taskExtras.repeatWeekdays", weekly: "taskExtras.repeatWeekly", monthly: "taskExtras.repeatMonthly" } as const;
const ESTIMATES: [number, string][] = [[15, "15m"], [30, "30m"], [60, "1h"], [120, "2h"], [240, "4h"]];

/**
 * Extra task rows on the phone (phone parity B4, 2026-12-09), after Labels in the design's key–value list:
 * Start, Repeat, Estimate, Time logged, Blocked by, Blocking, and one row per custom project field.
 * Same rules as the website drawer: Repeat needs a due date; dates are local days in the task's time zone.
 */
export function TaskExtraRows({ t, d, tz, act, prompt }: { t: TaskBits; d: DetailExtras; tz: string; act: (fn: () => Promise<unknown>) => void; prompt: (o: PromptOpts) => void }) {
  const c = useTheme();
  const tr = useT();
  const dueTz = t.dueTz ?? tz;
  const update = (patch: Record<string, unknown>) => act(() => rpc("task.update", t.id, patch));
  const link = (label: string) => <T size={14} tone="brandText" weight="600">{label}</T>;
  const dayLabel = (day: string) => fmtDate(dayToDate(day), { weekday: "short", day: "numeric", month: "short" }, "UTC");

  // ── Start date ──
  const pickStart = () =>
    pickScheduleTime((w) => update({ startDate: w.replace(/^local:/, "").slice(0, 10), dueTz }), tr("taskExtras.startDate"), { action: tr("taskExtras.startDate"), allDay: true, initial: t.startAt ? dayKey(new Date(t.startAt), dueTz) : null });
  const onStart = () =>
    t.startAt
      ? showSheet(tr("taskExtras.startDate"), [
          { label: tr("taskExtras.pickDate"), icon: "calendar", onPress: pickStart },
          { label: tr("taskExtras.noStart"), icon: "x", destructive: true, onPress: () => update({ startDate: null }) },
        ])
      : pickStart();

  // ── Repeat (needs a due date: the next copy is due one period after this one) ──
  const freq = d.recurrence?.freq ?? null;
  const freqLabel = (f: Freq | null) => (f ? tr(FREQ_KEY[f]) : tr("taskExtras.repeatNone"));
  const onRepeat = () =>
    !t.dueAt
      ? Alert.alert(tr("taskExtras.setDueFirst"), tr("taskExtras.setDueFirstBody"))
      : showSheet(tr("taskExtras.repeat"), FREQS.map((f) => ({ label: freqLabel(f), checked: freq === f, onPress: () => f !== freq && update({ recurrence: f ? { freq: f } : null }) })));

  // ── Estimate + time logged ──
  const est = d.estimateMinutes;
  const logged = d.loggedMinutes ?? 0;
  const askMinutes = (placeholder: string, initial: string, apply: (m: number) => void) =>
    prompt({
      placeholder,
      initial,
      save: async (v) => {
        const m = parseMinutes(v);
        if (m == null) throw new Error(tr("taskExtras.notATime"));
        apply(m);
      },
    });
  const onEstimate = () =>
    showSheet(tr("taskExtras.estimate"), [
      ...ESTIMATES.map(([m, label]) => ({ label, icon: "clock" as const, checked: est === m, onPress: () => update({ estimateMinutes: m }) })),
      { label: tr("taskExtras.oneDay"), icon: "clock", checked: est === 480, onPress: () => update({ estimateMinutes: 480 }) },
      { label: tr("taskExtras.custom"), icon: "edit", onPress: () => askMinutes(tr("taskExtras.estimatePh"), fmtMinutes(est), (m) => update({ estimateMinutes: m })) },
      ...(est != null ? [{ label: tr("taskExtras.noEstimate"), icon: "x" as const, destructive: true, onPress: () => update({ estimateMinutes: null }) }] : []),
    ]);
  const addLogged = (m: number) => update({ loggedMinutes: logged + m });
  const onLogged = () =>
    showSheet(tr("taskExtras.timeLogged"), [
      { label: tr("taskExtras.log30"), icon: "plus", onPress: () => addLogged(30) },
      { label: tr("taskExtras.log1h"), icon: "plus", onPress: () => addLogged(60) },
      { label: tr("taskExtras.logTime"), icon: "clock", onPress: () => askMinutes(tr("taskExtras.logTimePh"), "", addLogged) },
      { label: tr("taskExtras.changeTotal"), icon: "edit", onPress: () => askMinutes(tr("taskExtras.totalPh"), logged ? fmtMinutes(logged) : "", (m) => update({ loggedMinutes: m })) },
      ...(logged ? [{ label: tr("taskExtras.resetLogged"), icon: "x" as const, destructive: true, onPress: () => update({ loggedMinutes: 0 }) }] : []),
    ]);

  // ── Blocked by / Blocking ──
  const pill = (b: LinkedTask, tone: "danger" | "neutral", onPress: () => void) => (
    <Pressable key={b.id} accessibilityRole="button" accessibilityLabel={b.done ? tr("taskExtras.doneA11y", { key: b.key }) : `${b.key} ${b.title}`} onPress={onPress} hitSlop={4}>
      <Pill label={`${b.key}${b.done ? " ✓" : ""}`} tone={b.done ? "success" : tone} />
    </Pressable>
  );
  const onBlocker = (b: LinkedTask) =>
    showSheet(`${b.key} · ${b.title}`, [
      { label: tr("taskExtras.openTask"), icon: "tasks", onPress: () => router.push(`/task/${b.key}`) },
      {
        label: tr("taskExtras.removeBlocker"),
        icon: "x",
        destructive: true,
        onPress: () => act(() => rpc("task.blockedBy", t.id, b.key, false)),
      },
    ]);
  const addBlocker = () =>
    prompt({
      placeholder: tr("taskExtras.blockerPh", { example: `${t.key.split("-")[0]}-12` }),
      save: (v) => rpc("task.blockedBy", t.id, v.trim().toUpperCase(), true),
    });

  return (
    <>
      <KeyValue label={tr("taskExtras.start")} onPress={onStart}>
        {t.startAt ? <Pill icon="calendar" label={dayLabel(dayKey(new Date(t.startAt), dueTz))} /> : link(tr("taskExtras.setStart"))}
      </KeyValue>
      <KeyValue label={tr("taskExtras.repeat")} onPress={onRepeat}>
        {freq ? <Pill label={freqLabel(freq)} tone="brand" /> : <T size={14} tone="muted">{freqLabel(null)}</T>}
      </KeyValue>
      <KeyValue label={tr("taskExtras.estimate")} onPress={onEstimate}>
        {est != null ? <T size={14} weight="600">{fmtMinutes(est)}</T> : link(tr("taskExtras.setEstimate"))}
      </KeyValue>
      <KeyValue label={tr("taskExtras.timeLogged")} onPress={onLogged}>
        <T size={14} weight="600" tone={est != null && logged > est ? "danger" : "text"}>{logged ? fmtMinutes(logged) : "0m"}</T>
        {est != null ? <T size={13} tone="text2">{tr("taskExtras.ofEstimate", { time: fmtMinutes(est) })}</T> : null}
        <Pressable accessibilityRole="button" accessibilityLabel={tr("taskExtras.log30")} onPress={() => addLogged(30)} hitSlop={8}
          style={({ pressed }) => ({ paddingHorizontal: 8, height: 26, borderRadius: 8, justifyContent: "center", backgroundColor: pressed ? c.hover : c.tint })}>
          <T size={12} tone="brandText" weight="700">{tr("taskExtras.plus30")}</T>
        </Pressable>
        {est ? (
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: "100%", height: 4, borderRadius: 2, overflow: "hidden", backgroundColor: c.hover }}>
            <View style={{ height: 4, width: `${Math.min(100, Math.round((logged / est) * 100))}%`, backgroundColor: logged > est ? c.danger : c.success }} />
          </View>
        ) : null}
      </KeyValue>
      <KeyValue label={tr("taskExtras.blockedBy")}>
        {d.blockers.map((b) => pill(b, "danger", () => onBlocker(b)))}
        <Pressable accessibilityRole="button" accessibilityLabel={tr("taskExtras.addBlocker")} onPress={addBlocker} hitSlop={8} style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
          <Icon name="plus" size={15} color={c.brandText} />
          {link(tr("taskExtras.add"))}
        </Pressable>
      </KeyValue>
      {d.blocking.length > 0 && <KeyValue label={tr("taskExtras.blocking")}>{d.blocking.map((b) => pill(b, "neutral", () => router.push(`/task/${b.key}`)))}</KeyValue>}
      {d.fields.map((f) => <FieldRow key={f.id} f={f} value={d.customValues?.[f.id]} dueTz={dueTz} dayLabel={dayLabel} save={(v) => update({ customValues: { [f.id]: v } })} prompt={prompt} />)}
    </>
  );
}

/** One custom project field (Projects → fields): text / number in the bottom bar, choice in a sheet, date in the picker. */
function FieldRow({ f, value, dueTz, dayLabel, save, prompt }: { f: CustomField; value: unknown; dueTz: string; dayLabel: (day: string) => string; save: (v: unknown) => void; prompt: (o: PromptOpts) => void }) {
  const tr = useT();
  const set = value != null && value !== "";
  const shown = !set ? null : f.type === "date" && /^\d{4}-\d{2}-\d{2}/.test(String(value)) ? dayLabel(String(value)) : String(value);
  const clear: SheetItem = { label: tr("taskExtras.clearValue"), icon: "x", destructive: true, onPress: () => save(null) };
  const pickDay = () => pickScheduleTime((w) => save(w.replace(/^local:/, "").slice(0, 10)), f.name, { action: f.name, allDay: true, initial: set ? String(value).slice(0, 10) : null });
  const onPress = () => {
    if (f.type === "select") return showSheet(f.name, [...(f.options ?? []).map((o) => ({ label: o, checked: value === o, onPress: () => save(o) })), ...(set ? [clear] : [])]);
    if (f.type === "date") return set ? showSheet(f.name, [{ label: tr("taskExtras.pickDate"), icon: "calendar", onPress: pickDay }, clear]) : pickDay();
    prompt({
      placeholder: f.type === "number" ? tr("taskExtras.numberPh") : f.name || tr("taskExtras.textPh"),
      initial: set ? String(value) : "",
      allowEmpty: true,
      numeric: f.type === "number",
      save: async (v) => {
        if (f.type !== "number") return save(v || null);
        if (!v) return save(null);
        const n = Number(v.replace(",", "."));
        if (!Number.isFinite(n)) throw new Error(tr("taskExtras.notANumber"));
        save(n);
      },
    });
  };
  return (
    <KeyValue label={f.name} onPress={onPress}>
      {shown != null ? <T size={14} numberOfLines={2} style={{ flexShrink: 1 }}>{shown}</T> : <T size={14} tone="brandText" weight="600">{tr("taskExtras.setValue")}</T>}
    </KeyValue>
  );
}
