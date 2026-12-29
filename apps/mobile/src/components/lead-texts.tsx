import { useRef, useState } from "react";
import { Alert, TextInput, View } from "react-native";
import { useTheme } from "@/hooks/use-theme";
import { useT } from "@/lib/i18n";
import { rpc } from "@/lib/rpc";
import { useApi } from "@/lib/use-api";
import { RealtimeEvent } from "@connect/shared";
import { useRealtime } from "@/lib/realtime";
import { Btn } from "./kit";
import { T } from "./ui";

/** An id for one text. No native module, so this can go out as an over-the-air update. */
const newId = () => "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

export type LeadTexts = { name: string; canAuto: boolean; paused: boolean; handOff: string | null };
type Msg = { id: string; at: string; from: "customer" | "staff" | "ai" | "auto"; text: string; failed?: boolean };

/** The text chat with this customer, read live from the website the lead came from (same as the web lead page). */
export function LeadTextsPanel({ leadId, texts, canEdit, fmt, onChanged }: { leadId: string; texts: LeadTexts; canEdit: boolean; fmt: (iso: string) => string; onChanged: () => Promise<unknown> }) {
  const c = useTheme();
  const t = useT();
  const { data, refresh, error } = useApi<{ messages: Msg[]; canText: boolean; why: string | null }>(`/api/leads/${leadId}/texts`);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  const sendId = useRef<string | null>(null);
  useRealtime<{ id?: string }>(RealtimeEvent.LeadChanged, (p) => {
    if (p?.id === leadId) void refresh();
  });
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      await Promise.all([refresh(), onChanged()]);
    } catch (e) {
      Alert.alert(t("common.couldntDoThat"), e instanceof Error ? e.message : t("common.tryAgain"));
    } finally {
      setBusy(false);
    }
  };
  const send = () =>
    act(async () => {
      sendId.current ??= newId(); // the same id on a second try, so the customer can't get it twice
      await rpc("lead.text", leadId, text, sendId.current);
      sendId.current = null;
      setText("");
    });
  const who = (m: Msg) => (m.from === "customer" ? t("leads.customer") : m.from === "ai" ? `${texts.name} (AI)` : m.from === "auto" ? t("lead.text.auto") : t("lead.text.staff"));
  const messages = data?.messages ?? [];
  const shown = all ? messages : messages.slice(-6);
  return (
    <View style={{ marginTop: 12, padding: 14, gap: 10, borderRadius: 14, borderWidth: 1, borderColor: texts.handOff ? c.warning : c.border2, backgroundColor: c.surface }}>
      <T size={15} weight="700">{t("lead.text.title")}</T>
      {texts.handOff ? <T size={13} weight="700">{t("lead.text.needsYou", { why: texts.handOff })}</T> : null}
      {messages.length > shown.length ? <Btn height={36} label={t("lead.text.earlier")} onPress={() => setAll(true)} /> : null}
      {shown.map((m) => (
        <View key={m.id} style={{ alignSelf: m.from === "customer" ? "flex-start" : "flex-end", maxWidth: "88%", gap: 2 }}>
          <View style={{ borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: m.from === "customer" ? c.border2 : c.tint, backgroundColor: m.from === "customer" ? c.surface : c.tint }}>
            <T size={15} selectable>{m.text}</T>
          </View>
          <T size={12} tone={m.failed ? "danger" : "muted"} style={{ textAlign: m.from === "customer" ? "left" : "right" }}>{`${who(m)} · ${fmt(m.at)}${m.failed ? ` · ${t("lead.text.notDelivered")}` : ""}`}</T>
        </View>
      ))}
      {!messages.length || (error && !data) ? <T size={13} tone="text2">{error && !data ? t("lead.text.cantLoad") : data ? t("lead.text.none") : t("lead.text.loading")}</T> : null}
      {error && !data ? <Btn height={40} label={t("common.tryAgain")} onPress={() => void refresh()} /> : null}
      {canEdit && data ? (
        data.canText ? (
          <>
            <TextInput accessibilityLabel={t("lead.text.write")} placeholder={t("lead.text.write")} placeholderTextColor={c.muted} value={text} maxLength={1000} multiline
              onChangeText={(v) => {
                setText(v);
                sendId.current = null;
              }}
              style={{ minHeight: 60, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: c.border2, color: c.text, fontSize: 15, lineHeight: 21, textAlignVertical: "top" }} />
            <Btn kind="p" height={44} icon="chat" busy={busy} disabled={!text.trim()} label={t("lead.text.send")} onPress={() => void send()} />
          </>
        ) : (
          <T size={13} tone="text2">{data.why ?? t("lead.text.cantText")}</T>
        )
      ) : null}
      {texts.canAuto ? <T size={13} tone="text2">{t(texts.paused ? "lead.text.off" : "lead.text.on", { name: texts.name })}</T> : null}
      {texts.canAuto && canEdit ? <Btn height={40} busy={busy} label={t(texts.paused ? "lead.text.resume" : "lead.text.pause", { name: texts.name })} onPress={() => void act(() => rpc("lead.aiPause", leadId, !texts.paused))} /> : null}
    </View>
  );
}
