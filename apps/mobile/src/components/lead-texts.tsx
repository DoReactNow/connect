import { router } from "expo-router";
import { useRef, useState } from "react";
import { Alert, Pressable, TextInput, View } from "react-native";
import { useTheme } from "@/hooks/use-theme";
import { useT } from "@/lib/i18n";
import { rpc } from "@/lib/rpc";
import { useApi } from "@/lib/use-api";
import { RealtimeEvent } from "@connect/shared";
import { useRealtime } from "@/lib/realtime";
import { showSheet } from "@/lib/sheet";
import { pickForText } from "@/lib/upload";
import { AuthedImage } from "./authed-image";
import { Icon } from "./icon";
import { BottomBar, Btn } from "./kit";
import { T } from "./ui";

/** An id for one text. No native module, so this can go out as an over-the-air update. */
const newId = () => "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

export type LeadTexts = { name: string; canAuto: boolean; paused: boolean; handOff: string | null };
type Msg = { id: string; at: string; from: "customer" | "staff" | "ai" | "auto"; text: string; failed?: boolean; files?: Attached[] };
type Attached = { id: string; name: string; mime: string };
const MAX_FILES = 3;
const isPhoto = (f: Attached) => f.mime.startsWith("image/");

/**
 * The text chat with this customer, read live from the website the lead came from (same as the web lead page). The lead
 * screen keeps this, so a half-written text survives switching tabs. texts = null: texting is off for this website.
 */
export function useLeadTexts(leadId: string, texts: LeadTexts | null | undefined, onChanged: () => Promise<unknown>) {
  const t = useT();
  const { data, refresh, error } = useApi<{ messages: Msg[]; canText: boolean; canAttach?: boolean; why: string | null }>(texts ? `/api/leads/${leadId}/texts?pictures=1` : null);
  const [text, setText] = useState("");
  const [files, setFiles] = useState<Attached[]>([]);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const sendId = useRef<string | null>(null);
  useRealtime<{ id?: string }>(RealtimeEvent.LeadChanged, (p) => {
    if (texts && p?.id === leadId) void refresh();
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
  const write = (v: string) => {
    setText(v);
    sendId.current = null;
  };
  const attach = async (kind: "photo" | "camera" | "file") => {
    setAdding(true);
    try {
      const f = await pickForText(kind, leadId);
      if (f) {
        sendId.current = null;
        setFiles((x) => [...x, f]);
      }
    } catch (e) {
      Alert.alert(t("composer.couldntAttach"), e instanceof Error ? e.message : t("common.tryAgain"));
    } finally {
      setAdding(false);
    }
  };
  const detach = (id: string) => {
    sendId.current = null;
    setFiles((x) => x.filter((f) => f.id !== id));
  };
  const send = () =>
    act(async () => {
      sendId.current ??= newId(); // the same id on a second try, so the customer can't get it twice
      await rpc("lead.text", leadId, text, sendId.current, files.map((f) => f.id));
      write("");
      setFiles([]);
    });
  const pause = () => act(() => rpc("lead.aiPause", leadId, !texts?.paused));
  return { leadId, data, error, refresh, text, write, files, adding, attach, detach, busy, send, pause };
}
type Chat = ReturnType<typeof useLeadTexts>;

/** Why a person must answer. Sits under the tabs, which stay on screen, so it's seen even at the end of a long chat. */
export function LeadTextsNeed({ why }: { why: string }) {
  const c = useTheme();
  const t = useT();
  return (
    <View style={{ marginTop: 8, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: c.warnTint }}>
      <T size={14} weight="700" style={{ color: c.warning }}>{t("lead.text.needsYou", { why })}</T>
    </View>
  );
}

/** The Texts tab: who answers, and the chat. */
export function LeadTextsList({ chat, texts, canEdit, fmt }: { chat: Chat; texts: LeadTexts; canEdit: boolean; fmt: (iso: string) => string }) {
  const c = useTheme();
  const t = useT();
  const [all, setAll] = useState(false);
  const { data, error, refresh, busy } = chat;
  const who = (m: Msg) => (m.from === "customer" ? t("leads.customer") : m.from === "ai" ? `${texts.name} (AI)` : m.from === "auto" ? t("lead.text.auto") : t("lead.text.staff"));
  const messages = data?.messages ?? [];
  const open = (m: Msg, f: Attached) => {
    const photos = m.files!.filter(isPhoto);
    router.push({ pathname: "/image-viewer", params: { lead: chat.leadId, ids: photos.map((x) => x.id).join(","), start: String(photos.indexOf(f)) } });
  };
  const shown = all ? messages : messages.slice(-12);
  return (
    <View style={{ gap: 12, paddingTop: 12 }}>
      {texts.canAuto ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <T size={13} tone="text2" style={{ flex: 1 }}>{t(texts.paused ? "lead.text.off" : "lead.text.on", { name: texts.name })}</T>
          {canEdit ? <Btn height={36} size={13} busy={busy} label={t(texts.paused ? "lead.text.resume" : "lead.text.pause", { name: texts.name })} onPress={() => void chat.pause()} /> : null}
        </View>
      ) : null}
      {messages.length > shown.length ? <Btn height={36} label={t("lead.text.earlier")} onPress={() => setAll(true)} /> : null}
      {shown.map((m) => {
        const customer = m.from === "customer";
        const staff = m.from === "staff";
        const name = (f: Attached) => (customer ? t(isPhoto(f) ? "lead.text.theirPicture" : "lead.text.theirFile") : f.name);
        return (
          <View key={m.id} style={{ alignSelf: customer ? "flex-start" : "flex-end", maxWidth: "86%", gap: 3 }}>
            {m.files?.map((f) => (
              <View key={f.id} style={{ alignSelf: customer ? "flex-start" : "flex-end" }}>
                {isPhoto(f) ? (
                  <Pressable accessibilityRole="button" accessibilityLabel={name(f)} onPress={() => open(m, f)}>
                    <AuthedImage path={`/api/leads/${chat.leadId}/texts/files/${f.id}`} width={200} height={200} radius={16} label={name(f)} />
                  </Pressable>
                ) : (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 16, borderWidth: 1, borderColor: c.border, paddingHorizontal: 13, paddingVertical: 9 }}>
                    <Icon name="file" size={18} color={c.muted} />
                    <T size={14} weight="700" style={{ flexShrink: 1 }}>{name(f)}</T>
                  </View>
                )}
              </View>
            ))}
            {m.text ? <View style={{ alignSelf: customer ? "flex-start" : "flex-end", borderRadius: 16, borderBottomLeftRadius: customer ? 4 : 16, borderBottomRightRadius: customer ? 16 : 4, paddingHorizontal: 13, paddingVertical: 9, backgroundColor: customer ? c.hover : staff ? c.brand : c.tint }}>
              <T size={15} selectable style={staff ? { color: c.onBrand } : undefined}>{m.text}</T>
            </View> : null}
            <T size={12} tone={m.failed ? "danger" : "muted"} style={{ textAlign: customer ? "left" : "right" }}>{`${who(m)} · ${fmt(m.at)}${m.failed ? ` · ${t("lead.text.notDelivered")}` : ""}`}</T>
          </View>
        );
      })}
      {!messages.length ? <T size={14} tone="text2" style={{ textAlign: "center", paddingVertical: 24 }}>{error && !data ? t("lead.text.cantLoad") : data ? t("lead.text.none") : t("lead.text.loading")}</T> : null}
      {error && !data ? <Btn height={40} label={t("common.tryAgain")} onPress={() => void refresh()} /> : null}
    </View>
  );
}

/** The writing box at the bottom of the Texts tab. Send texts the real customer. */
export function LeadTextBox({ chat }: { chat: Chat }) {
  const c = useTheme();
  const t = useT();
  if (!chat.data) return null;
  const choose = () =>
    showSheet(t("lead.text.attach"), [
      { label: t("composer.photos"), icon: "image", onPress: () => void chat.attach("photo") },
      { label: t("composer.camera"), icon: "camera", onPress: () => void chat.attach("camera") },
      { label: "PDF", icon: "file", onPress: () => void chat.attach("file") },
    ]);
  return (
    <BottomBar>
      {chat.data.canText ? (
        <View style={{ flex: 1, gap: 10 }}>
        {chat.files.length ? (
          <View style={{ flexDirection: "row", gap: 12 }}>
            {chat.files.map((f) => (
              <View key={f.id} style={{ width: 72 }}>
                {isPhoto(f) ? <AuthedImage path={`/api/leads/${chat.leadId}/texts/files/${f.id}`} width={64} height={64} radius={12} label={f.name} /> : (
                  <View style={{ width: 64, height: 64, borderRadius: 12, borderWidth: 1, borderColor: c.border, alignItems: "center", justifyContent: "center", padding: 4 }}>
                    <Icon name="file" size={18} color={c.muted} />
                    <T size={10} numberOfLines={2} style={{ textAlign: "center" }}>{f.name}</T>
                  </View>
                )}
                <Pressable accessibilityRole="button" accessibilityLabel={t("lead.text.fileRemove", { name: f.name })} hitSlop={12} disabled={chat.busy} onPress={() => chat.detach(f.id)}
                  style={{ position: "absolute", top: -6, right: 0, width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: c.surface, borderWidth: 1, borderColor: c.border2 }}>
                  <Icon name="x" size={12} color={c.text2} />
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 10 }}>
          {chat.data.canAttach ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t("lead.text.attach")} accessibilityState={{ busy: chat.adding }} disabled={chat.adding || chat.busy || chat.files.length >= MAX_FILES} onPress={choose}
              style={{ width: 48, height: 48, borderRadius: 14, borderWidth: 1, borderColor: c.border2, alignItems: "center", justifyContent: "center", opacity: chat.adding || chat.files.length >= MAX_FILES ? 0.5 : 1 }}>
              <Icon name={chat.adding ? "loader" : "plus"} size={20} color={c.text2} />
            </Pressable>
          ) : null}
          <TextInput accessibilityLabel={t("lead.text.write")} placeholder={t(chat.files.length ? "lead.text.writeWithFile" : "lead.text.write")} placeholderTextColor={c.muted} value={chat.text} maxLength={1000} multiline onChangeText={chat.write}
            style={{ flex: 1, minHeight: 48, maxHeight: 130, paddingHorizontal: 14, paddingTop: 13, paddingBottom: 12, borderRadius: 14, borderWidth: 1, borderColor: c.border2, color: c.text, fontSize: 15, lineHeight: 21, textAlignVertical: "top" }} />
          <Btn kind="p" height={48} size={15} busy={chat.busy} disabled={chat.adding || (!chat.text.trim() && !chat.files.length)} label={t("lead.text.send")} onPress={() => void chat.send()} />
        </View>
        </View>
      ) : (
        <T size={13} tone="text2" style={{ flex: 1 }}>{chat.data.why ?? t("lead.text.cantText")}</T>
      )}
    </BottomBar>
  );
}
