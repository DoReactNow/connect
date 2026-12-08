import { useState } from "react";
import { Alert, Pressable, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { pickScheduleTime } from "@/components/chat/round2";
import { Icon } from "@/components/icon";
import { Btn, IconButton } from "@/components/kit";
import { T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { dayKey, fmtDue, localToIso, partsIn } from "@/lib/dates";
import { useT } from "@/lib/i18n";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";
import { CHANGE_TYPES, type ChangeRequest, type ChangeType, type LinkedTask } from "./shared";

/**
 * "Ask for a new date" on the phone (phone parity B4, 2026-12-09) — design TaskSendBack, same rules as the website:
 * an assignee sends the task back to the reviewer (or the creator when there's no reviewer) with a reason type, a
 * reason and, for "more time", a proposed due date; the banner shows it on the task until the reviewer accepts the
 * new date or keeps the original.
 */

type TaskBits = { id: string; title: string; dueAt: string | null; dueAllDay: boolean; dueTz: string | null; reviewerId: string | null; creatorId: string | null };

const first = (n: string) => n.split(" ")[0] ?? n;

/** The open request at the top of the task. Whoever it was sent to (or an owner / admin) answers it. */
export function ChangeBanner({ req, taskId, dueAllDay, tz, meId, isAdmin, name, act }: { req: ChangeRequest; taskId: string; dueAllDay: boolean; tz: string; meId?: string; isAdmin: boolean; name: (id: string | null) => string; act: (fn: () => Promise<unknown>) => void }) {
  const c = useTheme();
  const tr = useT();
  const canAnswer = (req.toUserId === meId || isAdmin) && req.byUserId !== meId;
  const type = CHANGE_TYPES.includes(req.type) ? tr(`taskExtras.request.${req.type}`) : req.type;
  return (
    <View accessibilityRole="summary" style={{ marginTop: 10, marginBottom: 4, padding: 12, borderRadius: 14, backgroundColor: c.warnTint, borderWidth: 1, borderColor: c.border }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
        <Icon name="reply" size={16} color={c.warning} />
        <T size={14} weight="700" style={{ flex: 1 }}>
          {req.byUserId === meId ? tr("taskExtras.youSentBack", { name: name(req.toUserId) }) : tr("taskExtras.nameSentBack", { name: name(req.byUserId) })} · {type}
        </T>
      </View>
      <T size={14} tone="text2" style={{ marginTop: 4, lineHeight: 20 }}>“{req.reason}”</T>
      {req.proposedDueAt ? <T size={14} weight="600" style={{ marginTop: 4 }}>{tr("taskExtras.newDateAsked", { date: fmtDue(req.proposedDueAt, dueAllDay, tz) })}</T> : null}
      {canAnswer ? (
        <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
          <Btn label={req.proposedDueAt ? tr("taskExtras.acceptNewDate") : tr("taskExtras.accept")} kind="p" icon="check" height={38} size={13} flex={1.2} onPress={() => act(() => rpc("task.resolveChange", taskId, true))} />
          <Btn label={tr("taskExtras.keepOriginal")} height={38} size={13} flex={1} onPress={() => act(() => rpc("task.resolveChange", taskId, false))} />
        </View>
      ) : (
        <T size={12} tone="muted" style={{ marginTop: 6 }}>{tr("taskExtras.waitingAnswer", { name: name(req.toUserId) })}</T>
      )}
    </View>
  );
}

/** Proposed date to start from: the due date + 2 days (like the website), in the task's own time zone. */
function defaultProposed(t: TaskBits, dueTz: string) {
  const base = new Date((t.dueAt ? Date.parse(t.dueAt) : Date.now()) + 2 * 86400_000);
  const p = partsIn(base, dueTz);
  return t.dueAt && !t.dueAllDay ? `${p.date}T${p.time}` : p.date;
}

/** The assignee's form, shown in place of the bottom bar (the keyboard lifts it with the reason box). */
export function AskChangePanel({ t, blocking, tz, name, onClose, onDone }: { t: TaskBits; blocking: LinkedTask[]; tz: string; name: (id: string | null) => string; onClose: () => void; onDone: () => void }) {
  const c = useTheme();
  const tr = useT();
  const insets = useSafeAreaInsets();
  const dueTz = t.dueTz ?? tz;
  const [type, setType] = useState<ChangeType>("more_time");
  const [proposed, setProposed] = useState<string>(() => defaultProposed(t, dueTz));
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);
  const to = t.reviewerId ?? t.creatorId;
  const toName = first(name(to));
  const moreTime = type === "more_time";
  const explain = tr(t.reviewerId ? (moreTime ? "taskExtras.sbReviewerDate" : "taskExtras.sbReviewer") : moreTime ? "taskExtras.sbCreatorDate" : "taskExtras.sbCreator", { name: toName });

  // Dependency warning: a later date can push the tasks waiting on this one
  const openBlocking = blocking.filter((b) => !b.done);
  const slipDays = moreTime && proposed && t.dueAt ? Math.round((Date.parse(proposed.slice(0, 10)) - Date.parse(dayKey(new Date(t.dueAt), dueTz))) / 86400_000) : 0;

  const pickType = () => showSheet(tr("taskExtras.askWhat"), CHANGE_TYPES.map((k) => ({ label: tr(`taskExtras.request.${k}`), checked: type === k, onPress: () => setType(k) })));
  const pickDate = () => pickScheduleTime((w) => setProposed(w.replace(/^local:/, "")), tr("taskExtras.proposedDue"), { action: tr("taskExtras.proposedDue"), allDay: true, initial: proposed });
  const send = async () => {
    if (!reason.trim() || sending) return;
    setSending(true);
    try {
      await rpc("task.requestChange", t.id, { type, reason: reason.trim(), proposedDue: moreTime ? proposed : null });
      onDone();
    } catch (e) {
      Alert.alert(tr("taskExtras.couldntSend"), e instanceof Error ? e.message : tr("common.tryAgain"));
    } finally {
      setSending(false);
    }
  };
  const chip = (label: string, icon: "down" | "calendar", a11y: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" accessibilityLabel={`${a11y}: ${label}`} onPress={onPress}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 6, height: 36, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: c.border2, backgroundColor: pressed ? c.hover : c.surface, maxWidth: "100%" })}>
      {icon === "calendar" ? <Icon name="calendar" size={15} color={c.text2} /> : null}
      <T size={14} weight="600" numberOfLines={1} style={{ flexShrink: 1 }}>{label}</T>
      {icon === "down" ? <Icon name="down" size={14} color={c.text2} /> : null}
    </Pressable>
  );
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: Math.max(insets.bottom, 10), borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface, gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size={12} tone="text2" numberOfLines={1}>{t.title}</T>
          <T size={17} weight="700" accessibilityRole="header">{tr("taskExtras.askTitle", { name: toName })}</T>
        </View>
        <IconButton icon="x" label={tr("taskExtras.cancelAsk")} onPress={onClose} />
      </View>
      <T size={13} tone="text2" style={{ lineHeight: 18 }}>{explain}</T>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {chip(tr(`taskExtras.request.${type}`), "down", tr("taskExtras.type"), pickType)}
        {moreTime ? chip(fmtDue(localToIso(proposed, dueTz), proposed.length === 10, dueTz), "calendar", tr("taskExtras.proposedDue"), pickDate) : null}
      </View>
      {moreTime && slipDays > 0 && openBlocking.length > 0 ? (
        <View accessibilityRole="alert" style={{ flexDirection: "row", gap: 8, padding: 10, borderRadius: 10, backgroundColor: c.warnTint }}>
          <Icon name="info" size={16} color={c.warning} />
          <T size={13} style={{ flex: 1, color: c.warning, lineHeight: 18 }}>
            {openBlocking.length === 1
              ? tr("taskExtras.slipOne", { task: `${openBlocking[0]!.key} · ${openBlocking[0]!.title}`, count: slipDays })
              : tr("taskExtras.slipMany", { n: openBlocking.length, keys: openBlocking.map((b) => b.key).join(", "), count: slipDays })}
          </T>
        </View>
      ) : null}
      {moreTime && slipDays < 0 ? <T size={12} tone="text2">{tr("taskExtras.earlierThanDue")}</T> : null}
      <TextInput autoFocus multiline accessibilityLabel={tr("taskExtras.reason")} placeholder={tr("taskExtras.reasonPh")} placeholderTextColor={c.muted} value={reason} onChangeText={setReason}
        style={{ minHeight: 64, maxHeight: 140, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10, borderRadius: 14, backgroundColor: c.well, borderWidth: 1, borderColor: c.border2, color: c.text, fontSize: 15, letterSpacing: 0, textAlignVertical: "top" }} />
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Btn label={tr("taskExtras.cancelAsk")} height={44} flex={1} onPress={onClose} />
        <Btn label={tr("taskExtras.send")} kind="p" icon="reply" height={44} flex={1.4} busy={sending} disabled={!reason.trim() || sending || (moreTime && !proposed)} onPress={() => void send()} />
      </View>
    </View>
  );
}
