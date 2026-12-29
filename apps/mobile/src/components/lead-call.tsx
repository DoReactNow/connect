import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useTheme } from "@/hooks/use-theme";
import { useT } from "@/lib/i18n";
import { Btn, Pill } from "./kit";
import { T } from "./ui";

export type LeadCall = {
  waitingSince: string;
  tapSeconds: number;
  extendMinutes: number;
  dueAt: string | null; // set while the call needs an answer
  outcome: string | null;
  by: string | null;
  mine: boolean;
  hidden: boolean;
};

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(i);
  }, []);
  return now;
}
const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const waitedText = (ms: number) => {
  const m = Math.floor(ms / 60000);
  return m < 60 ? clock(ms) : m < 2880 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${Math.floor(m / 1440)}d`;
};
const pretty = (p: string) => p.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, "+1 ($1) $2-$3");

/** In the lead list: time left on the call, or that the timer ran out. */
export function LeadCallTimer({ dueAt }: { dueAt: string }) {
  const left = new Date(dueAt).getTime() - useNow();
  const t = useT();
  return left <= 0 ? <T tone="danger" size={13} weight="700">{t("lead.tap.ranOut")}</T> : <T tone="brandText" size={13} weight="700">{`${t("lead.tap.onCall")} ${clock(left)}`}</T>;
}

/** Tap to call: "Call customer" shows the number and starts a timer; one tap says how the call went (same as the website). */
export function LeadCallPanel({ call, phone, canEdit, busy, onStart, onAnswer, onDial }: { call: LeadCall; phone: string | null; canEdit: boolean; busy: boolean; onStart: (incoming: boolean) => void; onAnswer: (a: "still_talking" | "spoke" | "no_answer" | "wrong_number") => void; onDial: () => void }) {
  const c = useTheme();
  const t = useT();
  const now = useNow();
  const left = call.dueAt ? new Date(call.dueAt).getTime() - now : null;
  const over = left !== null && left <= 0;
  const soon = left !== null && left <= 60_000;
  const last = left !== null ? null : call.outcome === "no_answer" ? t("lead.tap.lastNoAnswer") : call.outcome === "wrong_number" ? t("lead.tap.lastWrong") : call.outcome === "no_update" ? t("lead.tap.lastNoUpdate") : null;
  const waited = now - new Date(call.waitingSince).getTime();
  const toTap = call.tapSeconds * 1000 - waited;
  const number = phone && !call.hidden ? (
    <Pressable accessibilityRole="link" onPress={onDial} disabled={!canEdit} hitSlop={6}>
      <Text style={{ color: c.brandText, fontSize: 24, lineHeight: 30, fontWeight: "800" }}>{pretty(phone)}</Text>
    </Pressable>
  ) : null;
  const row = { flexDirection: "row" as const, gap: 8 };
  return (
    <View style={{ marginTop: 12, padding: 14, gap: 10, borderRadius: 14, borderWidth: 1, borderColor: over ? c.danger : soon ? c.warning : left !== null ? c.brand : c.border2, backgroundColor: c.surface }}>
      <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <T size={15} weight="700" style={{ flex: 1 }}>{left === null ? t("lead.tap.title") : call.mine || !call.by ? t("lead.tap.onCall") : t("lead.tap.onCallWith", { name: call.by })}</T>
        {left !== null ? (
          <Pill icon="clock" size={13} tone={over ? "danger" : soon ? "warning" : "brand"} label={over ? t("lead.tap.ranOut") : t("lead.tap.left", { time: clock(left) })} />
        ) : last ? null : toTap > 0 ? (
          <Pill icon="clock" size={13} tone="warning" label={t("lead.tap.toCall", { time: clock(toTap) })} />
        ) : (
          <Pill icon="clock" size={13} tone="danger" label={t("lead.tap.waiting", { time: waitedText(waited) })} />
        )}
      </View>
      {number}
      {left === null ? (
        <>
          {last || call.hidden ? <T size={13} tone="text2">{last ?? (canEdit ? t("lead.tap.hint") : t("lead.tap.hiddenOther"))}</T> : null}
          {canEdit ? (
            <>
              <Btn kind="p" height={48} size={15} icon="call" busy={busy} label={last ? t("lead.tap.again") : t("lead.tap.start")} onPress={() => onStart(false)} />
              <Btn height={44} busy={busy} label={t("lead.tap.incoming")} onPress={() => onStart(true)} />
            </>
          ) : null}
        </>
      ) : canEdit ? (
        <>
          <T size={13} tone="text2" weight={soon ? "700" : undefined}>{over ? t("lead.tap.ranOutAsk") : soon ? t("lead.tap.check") : t("lead.tap.how")}</T>
          <View style={row}>
            <Btn kind="p" height={44} flex={1} busy={busy} label={t("lead.tap.spoke")} onPress={() => onAnswer("spoke")} />
            <Btn height={44} flex={1} busy={busy} label={t("lead.tap.noAnswer")} onPress={() => onAnswer("no_answer")} />
          </View>
          <View style={row}>
            <Btn height={44} flex={1} busy={busy} label={t("lead.tap.still", { n: call.extendMinutes })} onPress={() => onAnswer("still_talking")} />
            <Btn height={44} flex={1} busy={busy} label={t("lead.tap.wrong")} onPress={() => onAnswer("wrong_number")} />
          </View>
          {over ? <Btn height={44} icon="call" busy={busy} label={t("lead.tap.again")} onPress={() => onStart(false)} /> : null}
        </>
      ) : null}
    </View>
  );
}
