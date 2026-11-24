import { router } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Icon } from "@/components/icon";
import { Btn, Chip } from "@/components/kit";
import { SheetFrame } from "@/components/sheet-frame";
import { useTheme } from "@/hooks/use-theme";
import { liveStatusText, PAUSE_TEXT, useMe } from "@/lib/me";
import { rpc } from "@/lib/rpc";
import { EMOJI, showSheet } from "@/lib/sheet";
import { daysIntoWeek } from "@/lib/dates";

type S = "available" | "away" | "dnd";
type Clear = "30m" | "1h" | "today" | "week" | "never";
const CLEAR: [Clear, string][] = [["30m", "30 min"], ["1h", "1 hour"], ["today", "Today"], ["week", "This week"], ["never", "Never"]];

/** Minutes until the chosen "Clear after" moment in the person's time zone (end of today / end of the week — Sunday, or Saturday if their week starts on Sunday). */
function minutesFor(c: Clear, tz: string) {
  if (c === "never") return null;
  if (c === "30m") return 30;
  if (c === "1h") return 60;
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "numeric", minute: "numeric", weekday: "short", hourCycle: "h23" }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  const left = 24 * 60 - (Number(p.hour) * 60 + Number(p.minute));
  if (c === "today") return Math.max(1, left);
  const dow = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(String(p.weekday)); // 0 = Monday
  return Math.max(1, left + (6 - daysIntoWeek(Math.max(0, dow))) * 24 * 60);
}

/**
 * Status sheet (design MStatus): custom status with emoji, "Clear after" chips, Available / Away / Do not disturb,
 * Save status. (The board's Busy and Invisible aren't decided yet, so they aren't offered.)
 */
export default function StatusSheet() {
  const c = useTheme();
  const { me, reload } = useMe();
  const cur = me?.status;
  const paused = cur?.text === PAUSE_TEXT;
  const [status, setStatus] = useState<S>(cur?.status ?? "available");
  const [text, setText] = useState(paused ? "" : (liveStatusText(me) ?? ""));
  const [emoji, setEmoji] = useState<string | null>(paused ? null : (cur?.emoji ?? null));
  const [clear, setClear] = useState<Clear>(cur?.expiresAt ? "today" : "never");
  const [busy, setBusy] = useState(false);
  const close = () => router.canGoBack() && router.back();
  const tz = me?.timezone ?? "Asia/Kolkata";
  const leads = !!me?.features.leads;
  const save = async () => {
    setBusy(true);
    try {
      await rpc("me.status", { status, text: text.trim() || null, emoji: text.trim() ? (emoji ?? null) : null, expiresInMinutes: text.trim() ? minutesFor(clear, tz) : null });
      if (leads && status !== "dnd") await rpc("lead.availability", status); // Away = no new leads (same as before)
      await reload();
      close();
    } catch (e) {
      Alert.alert("Couldn't save", e instanceof Error ? e.message : "Try again");
    } finally {
      setBusy(false);
    }
  };
  const opt = (k: S, dot: string, label: string, sub?: string) => (
    <Pressable key={k} accessibilityRole="radio" accessibilityState={{ checked: status === k }} onPress={() => setStatus(k)}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 14, minHeight: 56, paddingHorizontal: 20, backgroundColor: pressed ? c.hover : "transparent" })}>
      <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: dot }} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: c.text, fontSize: 16, fontWeight: "600" }}>{label}</Text>
        {sub ? <Text style={{ color: c.text2, fontSize: 12 }}>{sub}</Text> : null}
      </View>
      {status === k ? <Icon name="check" size={20} color={c.brandText} strokeWidth={2.4} /> : null}
    </Pressable>
  );
  return (
    <SheetFrame title="Set your status" onClose={close} keyboard>
      <ScrollView keyboardShouldPersistTaps="handled" bounces={false} style={{ flexGrow: 0, flexShrink: 1 }}>
        <View style={{ paddingHorizontal: 20, paddingBottom: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, height: 48, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: c.border2 }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Pick an emoji" hitSlop={6} onPress={() => showSheet("Emoji", [], { emojiGrid: { emojis: ["🏝️", "🏠", "🚗", "🍽️", "🤒", "📅", "🎧", "✈️", "🌙", ...EMOJI], onPick: setEmoji } })}>
              {emoji ? <Text style={{ fontSize: 20 }}>{emoji}</Text> : <Icon name="smile" size={22} color={c.muted} />}
            </Pressable>
            <TextInput accessibilityLabel="Custom status" value={text} onChangeText={setText} placeholder="What’s your status?" placeholderTextColor={c.muted} maxLength={80} style={{ flex: 1, color: c.text, fontSize: 15, letterSpacing: 0 }} />
            {text || emoji ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Clear" hitSlop={8} onPress={() => { setText(""); setEmoji(null); }}>
                <Icon name="x" size={18} color={c.muted} />
              </Pressable>
            ) : null}
          </View>
          <Text style={{ fontSize: 12, fontWeight: "700", color: c.text2, letterSpacing: 0.5, textTransform: "uppercase", marginTop: 14, marginBottom: 8 }}>Clear after</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {CLEAR.map(([k, l]) => <Chip key={k} label={l} on={clear === k} onPress={() => setClear(k)} />)}
          </View>
        </View>
        <View style={{ borderTopWidth: 1, borderTopColor: c.border }}>
          {opt("available", c.online, "Available")}
          {opt("away", c.away, "Away", leads ? "No new leads come to you" : undefined)}
          {opt("dnd", c.busy, "Do not disturb", "No notifications except new leads")}
        </View>
      </ScrollView>
      {/* Save stays pinned below the list (the list scrolls if the keyboard leaves little room) */}
      <View style={{ paddingHorizontal: 20, paddingTop: 12 }}>
        <Btn label="Save status" kind="p" height={48} size={15} busy={busy} onPress={() => void save()} />
      </View>
    </SheetFrame>
  );
}
