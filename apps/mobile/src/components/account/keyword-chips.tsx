import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { Icon } from "@/components/icon";
import { T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { useT } from "@/lib/i18n";
import { rpc } from "@/lib/rpc";

/**
 * Keyword alerts as chips with ✕ and "+ Add keyword" (phone parity C5, 2026-12-09) — same limits and messages as the
 * website's keyword-chips.tsx: lower case, 2–40 characters, up to 20. Saves on every change; on failure it goes back.
 */
export function KeywordChips({ initial, onSaved }: { initial: string[]; onSaved: () => Promise<void> | void }) {
  const c = useTheme();
  const t = useT();
  const [words, setWords] = useState(initial);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // Saved list changed elsewhere (website, another phone): show it — adjusted during render, not in an effect
  const savedKey = initial.join("|");
  const [seenKey, setSeenKey] = useState(savedKey);
  if (savedKey !== seenKey && !pending) {
    setSeenKey(savedKey);
    setWords(initial);
  }

  const save = (next: string[]) => {
    const before = words;
    setWords(next);
    setError(null);
    setPending(true);
    void rpc("me.keywords", next)
      .then(() => onSaved())
      .catch((e: unknown) => {
        setWords(before);
        setError(e instanceof Error ? e.message : t("common.tryAgain"));
      })
      .finally(() => setPending(false));
  };
  const add = () => {
    const w = draft.trim().toLowerCase();
    if (w.length < 2 || w.length > 40) return setError(t("account.keywordLength"));
    if (words.length >= 20) return setError(t("account.keywordMax"));
    setDraft("");
    setAdding(false);
    if (!words.includes(w)) save([...words, w]);
  };

  const chip = { flexDirection: "row", alignItems: "center", gap: 6, height: 32, borderRadius: 999 } as const;
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
        {words.map((k) => (
          <View key={k} style={[chip, { paddingLeft: 12, paddingRight: 4, backgroundColor: c.tint }]}>
            <Text style={{ color: c.brandText, fontSize: 14, fontWeight: "600" }}>{k}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={t("account.removeKeyword", { word: k })} hitSlop={6} disabled={pending}
              onPress={() => save(words.filter((x) => x !== k))}
              style={({ pressed }) => ({ width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.6 : 1 })}>
              <Icon name="x" size={14} color={c.brandText} strokeWidth={2} />
            </Pressable>
          </View>
        ))}
        {adding ? (
          <View style={[chip, { paddingLeft: 12, paddingRight: 4, borderWidth: 1, borderColor: c.brand, backgroundColor: c.surface }]}>
            <TextInput
              accessibilityLabel={t("account.newKeyword")}
              autoFocus
              value={draft}
              onChangeText={(v) => { setDraft(v); setError(null); }}
              onSubmitEditing={add}
              onBlur={() => !draft.trim() && setAdding(false)}
              maxLength={40}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="done"
              placeholder={t("account.keywordPlaceholder")}
              placeholderTextColor={c.muted}
              style={{ minWidth: 120, height: 30, paddingVertical: 0, color: c.text, fontSize: 14 }}
            />
            <Pressable accessibilityRole="button" onPress={add}
              style={({ pressed }) => ({ height: 24, paddingHorizontal: 10, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? c.brandHover : c.brand })}>
              <Text style={{ color: c.onBrand, fontSize: 12, fontWeight: "700" }}>{t("common.add")}</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable accessibilityRole="button" onPress={() => { setError(null); setAdding(true); }}
            style={({ pressed }) => [chip, { paddingHorizontal: 12, borderWidth: 1, borderColor: c.border, backgroundColor: pressed ? c.hover : "transparent" }]}>
            <Icon name="plus" size={14} color={c.text2} />
            <Text style={{ color: c.text2, fontSize: 14, fontWeight: "600" }}>{t("account.addKeyword")}</Text>
          </Pressable>
        )}
      </View>
      {error ? <T tone="danger" size={12} accessibilityRole="alert">{error}</T> : null}
    </View>
  );
}
