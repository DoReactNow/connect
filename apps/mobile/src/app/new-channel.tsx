import { Stack, router } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, ScrollView, Switch, TextInput, View } from "react-native";
import { Btn } from "@/components/kit";
import { KeyboardLift } from "@/components/keyboard-lift";
import { Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { rpc } from "@/lib/rpc";

/** New channel: name, what it's for, public or private. The creator becomes its channel admin (same as the website). */
export default function NewChannel() {
  const c = useTheme();
  const [name, setName] = useState("");
  const [topic, setTopic] = useState("");
  const [priv, setPriv] = useState(false);
  const [busy, setBusy] = useState(false);
  // Same shape the server keeps: lower case, dashes for spaces
  const clean = name.trim().toLowerCase().replace(/^#/, "").replace(/[\s_]+/g, "-").replace(/[^a-z0-9-]/g, "").replace(/-+/g, "-").replace(/^-|-$/g, "");
  const create = async () => {
    setBusy(true);
    try {
      const r = await rpc<{ id: string }>("chat.createChannel", { name: clean, kind: priv ? "private" : "channel", topic: topic.trim() || undefined });
      router.dismissTo("/(tabs)/chats");
      router.push({ pathname: "/chat/[id]", params: { id: r.id, title: `# ${clean}`, members: "1" } });
    } catch (e) {
      Alert.alert("Couldn't create the channel", e instanceof Error ? e.message : "Try again");
      setBusy(false);
    }
  };
  const field = { height: 48, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, paddingHorizontal: 14, fontSize: 16, color: c.text } as const;
  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: "New channel", headerBackTitle: "Back" }} />
      <KeyboardLift iosOffset={100}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 18 }}>
          <View style={{ gap: 6 }}>
            <T size={14} weight="600">Name</T>
            <View style={{ flexDirection: "row", alignItems: "center", ...field }}>
              <T size={16} tone="muted">#</T>
              <TextInput autoFocus value={name} onChangeText={setName} placeholder="e.g. night-sales" placeholderTextColor={c.muted} accessibilityLabel="Channel name" autoCapitalize="none" autoCorrect={false} maxLength={40}
                style={{ flex: 1, marginLeft: 4, fontSize: 16, color: c.text }} />
            </View>
            {name && clean !== name.trim() ? <T size={12} tone="text2">It will be called #{clean || "…"}</T> : <T size={12} tone="text2">Lower-case letters, numbers and dashes.</T>}
          </View>
          <View style={{ gap: 6 }}>
            <T size={14} weight="600">What’s it for? <T size={14} tone="muted">(optional)</T></T>
            <TextInput value={topic} onChangeText={setTopic} placeholder="e.g. Leads from the US night shift" placeholderTextColor={c.muted} accessibilityLabel="Channel topic" maxLength={250} style={field} />
          </View>
          <Pressable onPress={() => setPriv((v) => !v)} accessibilityRole="switch" accessibilityState={{ checked: priv }} style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 12, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border }}>
            <View style={{ flex: 1 }}>
              <T size={16} weight="600">Private channel</T>
              <T size={13} tone="text2">{priv ? "Only people you add can find and read it." : "Anyone in the organisation can find and join it."}</T>
            </View>
            <Switch value={priv} onValueChange={setPriv} accessibilityLabel="Private channel" trackColor={{ true: c.brand }} />
          </Pressable>
          <Btn kind="p" height={48} size={16} label="Create channel" disabled={clean.length < 2} busy={busy} onPress={() => void create()} />
        </ScrollView>
      </KeyboardLift>
    </Screen>
  );
}
