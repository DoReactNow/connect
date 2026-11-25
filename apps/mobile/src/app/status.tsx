import { useState } from "react";
import { Alert, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Icon } from "@/components/icon";
import { router } from "expo-router";
import { RealtimeEvent } from "@connect/shared";
import { Btn, Chip, PresenceDot, type Presence } from "@/components/kit";
import { SheetFrame } from "@/components/sheet-frame";
import { useTheme } from "@/hooks/use-theme";
import { useCloseOnce } from "@/lib/close-once";
import { liveStatusText, PAUSE_TEXT, useMe, type StatusKind } from "@/lib/me";
import { useSocket } from "@/lib/realtime";
import { rpc } from "@/lib/rpc";
import { pickEmoji } from "@/lib/emoji-pick";
import { useT, type TKey } from "@/lib/i18n";

type S = StatusKind;
type Clear = "30m" | "1h" | "4h" | "today" | "week" | "never";
const CLEAR: [Clear, TKey][] = [["30m", "status.clear30m"], ["1h", "status.clear1h"], ["4h", "status.clear4h"], ["today", "status.clearToday"], ["week", "status.clearWeek"], ["never", "status.clearNever"]];

/**
 * Status sheet (design MStatus): custom status with emoji, "Clear after" chips, Available / Away / Busy /
 * Do not disturb / Invisible (decision R2-3), Out of office, Save status. "Clear after" ends the whole status
 * (back to Available) — the server works out Today / This week in my time zone.
 */
export default function StatusSheet() {
  const c = useTheme();
  const t = useT();
  const { me, reload } = useMe();
  const cur = me?.status;
  const paused = cur?.text === PAUSE_TEXT;
  const [status, setStatus] = useState<S>(cur?.status ?? "available");
  const [text, setText] = useState(paused ? "" : (liveStatusText(me) ?? ""));
  const [emoji, setEmoji] = useState<string | null>(paused ? null : (cur?.emoji ?? null));
  const [clear, setClear] = useState<Clear>(cur?.expiresAt && !paused ? "today" : "never");
  const socket = useSocket();
  const [busy, setBusy] = useState(false);
  const close = useCloseOnce();
  const leads = !!me?.features.leads;
  const save = async () => {
    setBusy(true);
    try {
      const r = await rpc<{ status: S; expiresAt: string | null }>("me.status", { status, text: text.trim() || null, emoji: text.trim() ? (emoji ?? null) : null, clearAfter: clear });
      // Invisible: tell the live server now so others see me Offline straight away (it also ends with "Clear after")
      socket?.emit(RealtimeEvent.PresenceSet, { invisible: r?.status === "invisible", until: r?.expiresAt ?? null });
      await reload();
      close();
    } catch (e) {
      Alert.alert(t("common.couldntSave"), e instanceof Error ? e.message : t("common.tryAgain"));
    } finally {
      setBusy(false);
    }
  };
  const opt = (k: S, dot: Presence, label: string, sub?: string) => (
    <Pressable key={k} accessibilityRole="radio" accessibilityState={{ checked: status === k }} onPress={() => setStatus(k)}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 14, minHeight: 56, paddingHorizontal: 20, backgroundColor: pressed ? c.hover : "transparent" })}>
      <PresenceDot presence={dot} size={14} ring={c.raised} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: c.text, fontSize: 16, fontWeight: "600" }}>{label}</Text>
        {sub ? <Text style={{ color: c.text2, fontSize: 12 }}>{sub}</Text> : null}
      </View>
      {status === k ? <Icon name="check" size={20} color={c.brandText} strokeWidth={2.4} /> : null}
    </Pressable>
  );
  return (
    <SheetFrame title={t("status.title")} onClose={close} keyboard>
      <ScrollView keyboardShouldPersistTaps="handled" bounces={false} style={{ flexGrow: 0, flexShrink: 1 }}>
        <View style={{ paddingHorizontal: 20, paddingBottom: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, height: 48, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: c.border2 }}>
            <Pressable accessibilityRole="button" accessibilityLabel={t("status.pickEmoji")} hitSlop={6} onPress={() => pickEmoji(t("status.statusEmoji"), setEmoji)}>
              {emoji ? <Text style={{ fontSize: 20 }}>{emoji}</Text> : <Icon name="smile" size={22} color={c.muted} />}
            </Pressable>
            <TextInput accessibilityLabel={t("status.custom")} value={text} onChangeText={setText} placeholder={t("status.placeholder")} placeholderTextColor={c.muted} maxLength={80} style={{ flex: 1, color: c.text, fontSize: 15, letterSpacing: 0 }} />
            {text || emoji ? (
              <Pressable accessibilityRole="button" accessibilityLabel={t("status.clear")} hitSlop={8} onPress={() => { setText(""); setEmoji(null); }}>
                <Icon name="x" size={18} color={c.muted} />
              </Pressable>
            ) : null}
          </View>
          <Text style={{ fontSize: 12, fontWeight: "700", color: c.text2, letterSpacing: 0.5, textTransform: "uppercase", marginTop: 14, marginBottom: 8 }}>{t("status.clearAfter")}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {CLEAR.map(([k, l]) => <Chip key={k} label={t(l)} on={clear === k} onPress={() => setClear(k)} />)}
          </View>
        </View>
        <View style={{ borderTopWidth: 1, borderTopColor: c.border }}>
          {opt("available", "online", t("status.kinds.available"))}
          {opt("away", "away", t("status.kinds.away"), leads ? t("status.awayLeads") : undefined)}
          {opt("busy", "busy", t("status.kinds.busy"), t("status.busyHint"))}
          {opt("dnd", "busy", t("status.kinds.dnd"), leads ? t("status.dndLeads") : t("status.dndHint"))}
          {opt("invisible", "invisible", t("status.kinds.invisible"), t("status.invisibleHint"))}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={cur?.oooLabel ? t("status.oooA11y", { date: cur.oooLabel }) : t("status.setOoo")} onPress={() => { close(); setTimeout(() => router.push("/out-of-office" as never), 250); }}
          style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 14, minHeight: 56, paddingHorizontal: 20, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: pressed ? c.hover : "transparent" })}>
          <Icon name="calendar" size={20} color={cur?.oooLabel ? c.warning : c.text2} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.text, fontSize: 16, fontWeight: "600" }}>{t("status.ooo")}</Text>
            <Text style={{ color: cur?.oooLabel ? c.warning : c.text2, fontSize: 12 }}>{cur?.oooLabel ? t("status.oooOn", { date: cur.oooLabel }) : t("status.oooOff")}</Text>
          </View>
          <Icon name="right" size={18} color={c.muted} />
        </Pressable>
      </ScrollView>
      {/* Save stays pinned below the list (the list scrolls if the keyboard leaves little room) */}
      <View style={{ paddingHorizontal: 20, paddingTop: 12 }}>
        <Btn label={t("status.save")}
 kind="p" height={48} size={15} busy={busy} onPress={() => void save()} />
      </View>
    </SheetFrame>
  );
}
