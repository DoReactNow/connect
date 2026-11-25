import { useEffect } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { Icon } from "@/components/icon";
import { useTone } from "@/components/kit";
import { SheetFrame } from "@/components/sheet-frame";
import { useTheme } from "@/hooks/use-theme";
import { closeSheet, currentSheet, sheetGone } from "@/lib/sheet";
import { useT } from "@/lib/i18n";

/** The sheet itself (see lib/sheet.tsx; design MLongPress / MAttach / p6.py → sheet). */
export default function SheetScreen() {
  const c = useTheme();
  const tone = useTone();
  const tr = useT();
  const sheet = currentSheet();
  useEffect(() => () => sheetGone(), []);
  if (!sheet) return <Pressable style={{ flex: 1 }} onPress={() => closeSheet()} />;
  const round = { width: 44, height: 44, borderRadius: 22, backgroundColor: c.hover, alignItems: "center", justifyContent: "center" } as const;
  return (
    <SheetFrame title={sheet.title} subtitle={sheet.subtitle} onClose={() => closeSheet()}>
      <ScrollView bounces={false} keyboardShouldPersistTaps="handled">
        {sheet.reactions && (
          <View style={{ flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 14 }}>
            {sheet.reactions.emojis.map((e) => (
              <Pressable key={e} accessibilityRole="button" accessibilityLabel={tr("chat.reactA11y", { emoji: e })} onPress={() => closeSheet(() => sheet.reactions!.onPick(e))} style={({ pressed }) => [round, pressed && { backgroundColor: c.border }]}>
                <Text style={{ fontSize: 22 }}>{e}</Text>
              </Pressable>
            ))}
            {sheet.reactions.onMore && (
              <Pressable accessibilityRole="button" accessibilityLabel={tr("chat.moreReactions")}
 onPress={() => closeSheet(sheet.reactions!.onMore)} style={({ pressed }) => [round, pressed && { backgroundColor: c.border }]}>
                <Icon name="plus" size={20} color={c.text2} />
              </Pressable>
            )}
          </View>
        )}
        {sheet.preview && (
          <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
            <View style={{ paddingVertical: 10, paddingHorizontal: 12, borderRadius: 14, backgroundColor: c.well, borderWidth: 1, borderColor: c.border }}>
              <Text style={{ color: c.text, fontSize: 13, fontWeight: "700" }}>{sheet.preview.author} <Text style={{ fontWeight: "400", color: c.muted }}>· {sheet.preview.time}</Text></Text>
              {sheet.preview.text ? <Text numberOfLines={3} style={{ color: c.text2, fontSize: 14, marginTop: 2 }}>{sheet.preview.text}</Text> : null}
            </View>
          </View>
        )}
        {sheet.tiles && (
          <View style={{ flexDirection: "row", paddingHorizontal: 12, paddingBottom: 8 }}>
            {sheet.tiles.map((t) => {
              const [, fg] = tone(t.tone);
              return (
                <Pressable key={t.label} accessibilityRole="button" accessibilityLabel={t.label} onPress={() => closeSheet(t.onPress)} style={({ pressed }) => ({ flex: 1, alignItems: "center", gap: 8, opacity: pressed ? 0.7 : 1 })}>
                  <View style={{ width: 60, height: 60, borderRadius: 18, backgroundColor: fg, alignItems: "center", justifyContent: "center" }}>
                    <Icon name={t.icon} size={26} color="#FFFFFF" strokeWidth={2} />
                  </View>
                  <Text style={{ color: c.text, fontSize: 13, fontWeight: "600" }}>{t.label}</Text>
                </Pressable>
              );
            })}
          </View>
        )}
        {sheet.emojiGrid && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 10, paddingBottom: 8 }}>
            {sheet.emojiGrid.emojis.map((e) => (
              <Pressable key={e} accessibilityRole="button" accessibilityLabel={e} onPress={() => closeSheet(() => sheet.emojiGrid!.onPick(e))} style={({ pressed }) => ({ width: "12.5%", aspectRatio: 1, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: pressed ? c.hover : "transparent" })}>
                <Text style={{ fontSize: 26 }}>{e}</Text>
              </Pressable>
            ))}
          </View>
        )}
        {sheet.row ? (
          <View style={{ flexDirection: "row", justifyContent: "space-around", paddingHorizontal: 12, paddingBottom: 8 }}>
            {sheet.items.map((it) => (
              <Pressable key={it.label} accessibilityRole="button" accessibilityLabel={it.label} onPress={() => closeSheet(it.onPress)} style={({ pressed }) => [round, pressed && { backgroundColor: c.border }]}>
                <Text style={{ fontSize: 22 }}>{it.label}</Text>
              </Pressable>
            ))}
          </View>
        ) : sheet.items.length ? (
          <View style={{ borderTopWidth: sheet.reactions || sheet.preview || sheet.tiles ? 1 : 0, borderTopColor: c.border }}>
            {sheet.items.map((it, i) => {
              const col = it.destructive ? c.danger : c.text;
              return (
                <Pressable key={`${i}-${it.label}`} accessibilityRole="button" accessibilityState={it.checked != null ? { selected: it.checked } : undefined} onPress={() => closeSheet(it.onPress)}
                  style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 14, minHeight: 52, paddingVertical: it.hint ? 8 : 0, paddingHorizontal: 20, backgroundColor: pressed ? c.hover : "transparent" })}>
                  {it.icon ? <Icon name={it.icon} size={21} color={it.destructive ? c.danger : c.text2} /> : null}
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: col, fontSize: 16, fontWeight: it.checked ? "700" : "500" }} numberOfLines={2}>{it.label}</Text>
                    {it.hint ? <Text style={{ color: c.text2, fontSize: 12, marginTop: 1 }}>{it.hint}</Text> : null}
                  </View>
                  {it.right ? <Text style={{ color: c.muted, fontSize: 14 }}>{it.right}</Text> : null}
                  {it.checked ? <Icon name="check" size={20} color={c.brandText} strokeWidth={2.4} /> : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </ScrollView>
    </SheetFrame>
  );
}
