import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { T } from "@/components/ui";
import { Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { showSheet } from "@/lib/sheet";
import { pickAndUpload, type Uploaded } from "@/lib/upload";

/** Message box: text, attachments (camera / photos / files ≤ 2 MB), and edit mode. */
export function Composer({ conversationId, placeholder, onSend, editing, onCancelEdit }: { conversationId: string; placeholder: string; onSend: (body: string, attachmentIds: string[]) => Promise<void>; editing?: { body: string } | null; onCancelEdit?: () => void }) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const [text, setText] = useState(editing?.body ?? "");
  const [files, setFiles] = useState<Uploaded[]>([]);
  const [busy, setBusy] = useState(false);
  const attach = (kind: "photo" | "camera" | "file") =>
    void (async () => {
      try {
        setBusy(true);
        const f = await pickAndUpload(kind, conversationId);
        if (f) setFiles((x) => [...x, f]);
      } catch (e) {
        Alert.alert("Couldn't attach", e instanceof Error ? e.message : "Try again");
      } finally {
        setBusy(false);
      }
    })();
  const send = async () => {
    const body = text.trim();
    if (!body && !files.length) return;
    setBusy(true);
    try {
      await onSend(body, files.map((f) => f.id));
      setText("");
      setFiles([]);
    } catch (e) {
      Alert.alert("Not sent", e instanceof Error ? e.message : "Try again");
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ borderTopWidth: 1, borderColor: c.border, backgroundColor: c.surface, paddingHorizontal: Spacing.three, paddingTop: Spacing.two, paddingBottom: Math.max(insets.bottom, Spacing.two) }}>
      {editing && (
        <View style={{ flexDirection: "row", justifyContent: "space-between", paddingBottom: 4 }}>
          <T tone="brandText" size={13} weight="600">Editing message</T>
          <Pressable onPress={onCancelEdit}><T tone="text2" size={13}>Cancel</T></Pressable>
        </View>
      )}
      {files.length > 0 && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, paddingBottom: 6 }}>
          {files.map((f) => (
            <Pressable key={f.id} onPress={() => setFiles((x) => x.filter((y) => y.id !== f.id))} style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: Radius.sm, backgroundColor: c.well }}>
              <T size={12}>📎 {f.name} ✕</T>
            </Pressable>
          ))}
        </View>
      )}
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: Spacing.two }}>
        {!editing && (
          <Pressable accessibilityLabel="Attach" onPress={() => showSheet("Attach", [{ label: "Take photo", onPress: () => attach("camera") }, { label: "Photo library", onPress: () => attach("photo") }, { label: "File", onPress: () => attach("file") }])} style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}>
            <T size={24} tone="text2">＋</T>
          </Pressable>
        )}
        <TextInput accessibilityLabel={placeholder} value={text} onChangeText={setText} placeholder={placeholder} placeholderTextColor={c.muted} multiline style={{ flex: 1, minHeight: 40, maxHeight: 140, borderRadius: Radius.md, borderWidth: 1, borderColor: c.border2, paddingHorizontal: Spacing.three, paddingTop: 10, paddingBottom: 10, color: c.text, fontSize: 16, backgroundColor: c.bg, letterSpacing: 0 }} />
        <Pressable accessibilityRole="button" accessibilityLabel={editing ? "Save" : "Send"} onPress={() => void send()} disabled={busy} style={{ height: 40, paddingHorizontal: Spacing.three, borderRadius: Radius.md, backgroundColor: c.brand, alignItems: "center", justifyContent: "center" }}>
          {busy ? <ActivityIndicator color={c.onBrand} /> : <T weight="700" style={{ color: c.onBrand }}>{editing ? "Save" : "Send"}</T>}
        </Pressable>
      </View>
    </View>
  );
}
