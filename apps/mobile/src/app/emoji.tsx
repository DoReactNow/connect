import { EMOJI_GROUPS, searchEmoji } from "@connect/shared/emoji";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { FlatList, Pressable, Text, TextInput, View } from "react-native";
import { Icon } from "@/components/icon";
import { SheetFrame } from "@/components/sheet-frame";
import { useTheme } from "@/hooks/use-theme";
import { useCloseOnce } from "@/lib/close-once";
import { emojiPicked, recentEmoji } from "@/lib/emoji-pick";
import { CustomEmojiImage, useChatExtras } from "@/components/chat/round2";
import { useT, type TKey } from "@/lib/i18n";

type E = { char: string; name: string };
const TABS = ["🕘", "😀", "👋", "🐶", "🍔", "✈️", "⚽", "💡", "❤️"];
const CUSTOM = /^:([a-z0-9_-]{2,32}):$/;

/** Full emoji picker (composer Emoji button, More reactions, custom status): search, Recent, every group. */
export default function EmojiScreen() {
  const c = useTheme();
  const t = useT();
  /** Group names in the person's language (an unknown one stays as it is). */
  const groupName = (g: string) => {
    const k = `chat.emojiGroups.${g}` as TKey;
    const v = t(k);
    return v === k ? g : v;
  };
  const { title, custom } = useLocalSearchParams<{ title?: string; custom?: string }>();
  // The team's own emoji ("Your team", first) — for messages and reactions; admins add them on the website
  const { emoji: teamAll, emojiMap } = useChatExtras();
  const team = useMemo(() => (custom === "1" ? teamAll : []), [custom, teamAll]);
  const [q, setQ] = useState("");
  const [tab, setTab] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => {
    void recentEmoji().then(setRecent);
  }, []);
  const groups = useMemo(
    () => [
      ...(team.length ? [{ group: t("chat.emojiYourTeam"), items: team.map((e) => ({ char: `:${e.name}:`, name: e.name })) }] : []),
      { group: t("chat.emojiRecent"), items: recent.filter((ch) => !CUSTOM.test(ch) || team.some((x) => `:${x.name}:` === ch)).map((ch) => ({ char: ch, name: t("chat.recentlyUsed") })) },
      ...EMOJI_GROUPS.map((g) => ({ ...g, group: groupName(g.group) })),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [recent, team, t],
  );
  const tabs = [...(team.length ? ["⭐"] : []), ...TABS];
  const needle = q.trim().toLowerCase().replace(/^:|:$/g, "");
  const items: E[] = q.trim() ? [...team.filter((e) => e.name.includes(needle)).map((e) => ({ char: `:${e.name}:`, name: e.name })), ...searchEmoji(q, 200)] : (groups[Math.min(tab, groups.length - 1)]?.items ?? []);
  const close = useCloseOnce();
  const pick = (e: string) => {
    emojiPicked(e);
    close();
  };
  return (
    <SheetFrame title={title || t("chat.emoji")} onClose={close} keyboard maxHeight="86%">
      <View style={{ paddingHorizontal: 16, gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 42, borderRadius: 12, backgroundColor: c.well, paddingHorizontal: 12 }}>
          <Icon name="search" size={18} color={c.muted} />
          <TextInput value={q} onChangeText={setQ} placeholder={t("chat.searchEmoji")} placeholderTextColor={c.muted} accessibilityLabel={t("chat.searchEmoji")} autoCorrect={false} autoCapitalize="none"
            style={{ flex: 1, fontSize: 15, color: c.text }} />
          {q ? <Pressable accessibilityRole="button" accessibilityLabel={t("chat.clearSearch")} hitSlop={8} onPress={() => setQ("")}><Icon name="x" size={18} color={c.muted} /></Pressable> : null}
        </View>
        {!q.trim() && (
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            {groups.map((g, i) => (
              <Pressable key={g.group} accessibilityRole="tab" accessibilityLabel={g.group} accessibilityState={{ selected: tab === i }} onPress={() => setTab(i)}
                style={{ width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: tab === i ? c.tint : "transparent" }}>
                <Text style={{ fontSize: 18, opacity: tab === i ? 1 : 0.6 }}>{tabs[i]}</Text>
              </Pressable>
            ))}
          </View>
        )}
        <Text style={{ fontSize: 12, fontWeight: "700", letterSpacing: 0.5, color: c.text2 }}>{q.trim() ? (items.length ? t("chat.nFound", { count: items.length }) : t("chat.noEmoji", { q: q.trim() })) :
 groups[Math.min(tab, groups.length - 1)]!.group.toUpperCase()}</Text>
      </View>
      <FlatList
        data={items}
        keyExtractor={(e) => e.char}
        numColumns={8}
        keyboardShouldPersistTaps="handled"
        style={{ height: 320 }}
        contentContainerStyle={{ paddingHorizontal: 10, paddingBottom: 12 }}
        renderItem={({ item }) => (
          <Pressable accessibilityRole="button" accessibilityLabel={CUSTOM.test(item.char) ? item.char : item.name} onPress={() => pick(item.char)}
            style={({ pressed }) => ({ width: "12.5%", aspectRatio: 1, alignItems: "center", justifyContent: "center", borderRadius: 10, backgroundColor: pressed ? c.hover : "transparent" })}>
            {CUSTOM.test(item.char) && emojiMap.get(item.char.slice(1, -1)) ? <CustomEmojiImage url={emojiMap.get(item.char.slice(1, -1))!} name={item.char.slice(1, -1)} size={30} /> : <Text style={{ fontSize: 26 }}>{item.char}</Text>}
          </Pressable>
        )}
      />
    </SheetFrame>
  );
}
