import { EMOJI_GROUPS, searchEmoji } from "@connect/shared/emoji";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { FlatList, Pressable, Text, TextInput, View } from "react-native";
import { Icon } from "@/components/icon";
import { SheetFrame } from "@/components/sheet-frame";
import { useTheme } from "@/hooks/use-theme";
import { useCloseOnce } from "@/lib/close-once";
import { emojiPicked, recentEmoji } from "@/lib/emoji-pick";

type E = { char: string; name: string };
const TABS = ["🕘", "😀", "👋", "🐶", "🍔", "✈️", "⚽", "💡", "❤️"];

/** Full emoji picker (composer Emoji button, More reactions, custom status): search, Recent, every group. */
export default function EmojiScreen() {
  const c = useTheme();
  const { title } = useLocalSearchParams<{ title?: string }>();
  const [q, setQ] = useState("");
  const [tab, setTab] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => {
    void recentEmoji().then(setRecent);
  }, []);
  const groups = useMemo(() => [{ group: "Recent", items: recent.map((ch) => ({ char: ch, name: "recently used" })) }, ...EMOJI_GROUPS], [recent]);
  const items: E[] = q.trim() ? searchEmoji(q, 200) : (groups[tab]?.items ?? []);
  const close = useCloseOnce();
  const pick = (e: string) => {
    emojiPicked(e);
    close();
  };
  return (
    <SheetFrame title={title || "Emoji"} onClose={close} keyboard maxHeight="86%">
      <View style={{ paddingHorizontal: 16, gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 42, borderRadius: 12, backgroundColor: c.well, paddingHorizontal: 12 }}>
          <Icon name="search" size={18} color={c.muted} />
          <TextInput value={q} onChangeText={setQ} placeholder="Search emoji" placeholderTextColor={c.muted} accessibilityLabel="Search emoji" autoCorrect={false} autoCapitalize="none"
            style={{ flex: 1, fontSize: 15, color: c.text }} />
          {q ? <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={8} onPress={() => setQ("")}><Icon name="x" size={18} color={c.muted} /></Pressable> : null}
        </View>
        {!q.trim() && (
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            {groups.map((g, i) => (
              <Pressable key={g.group} accessibilityRole="tab" accessibilityLabel={g.group} accessibilityState={{ selected: tab === i }} onPress={() => setTab(i)}
                style={{ width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: tab === i ? c.tint : "transparent" }}>
                <Text style={{ fontSize: 18, opacity: tab === i ? 1 : 0.6 }}>{TABS[i]}</Text>
              </Pressable>
            ))}
          </View>
        )}
        <Text style={{ fontSize: 12, fontWeight: "700", letterSpacing: 0.5, color: c.text2 }}>{q.trim() ? (items.length ? `${items.length} found` : `No emoji for “${q.trim()}”`) : groups[tab]!.group.toUpperCase()}</Text>
      </View>
      <FlatList
        data={items}
        keyExtractor={(e) => e.char}
        numColumns={8}
        keyboardShouldPersistTaps="handled"
        style={{ height: 320 }}
        contentContainerStyle={{ paddingHorizontal: 10, paddingBottom: 12 }}
        renderItem={({ item }) => (
          <Pressable accessibilityRole="button" accessibilityLabel={item.name} onPress={() => pick(item.char)}
            style={({ pressed }) => ({ width: "12.5%", aspectRatio: 1, alignItems: "center", justifyContent: "center", borderRadius: 10, backgroundColor: pressed ? c.hover : "transparent" })}>
            <Text style={{ fontSize: 26 }}>{item.char}</Text>
          </Pressable>
        )}
      />
    </SheetFrame>
  );
}
