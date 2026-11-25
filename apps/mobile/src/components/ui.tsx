import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, type TextProps, type ViewProps } from "react-native";
import { Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

export function Screen({ style, ...p }: ViewProps) {
  const c = useTheme();
  return <View style={[{ flex: 1, backgroundColor: c.bg }, style]} {...p} />;
}

export function T({ style, tone = "text", size = 15, weight, ...p }: TextProps & { tone?: "text" | "text2" | "muted" | "danger" | "brandText" | "success"; size?: number; weight?: "400" | "600" | "700" }) {
  const c = useTheme();
  return <Text style={[{ color: c[tone], fontSize: size, fontWeight: weight ?? "400" }, style]} {...p} />;
}

export function Button({ label, onPress, busy, kind = "primary", disabled }: { label: string; onPress: () => void; busy?: boolean; kind?: "primary" | "secondary"; disabled?: boolean }) {
  const c = useTheme();
  const primary = kind === "primary";
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={busy || disabled}
      style={({ pressed }) => [s.btn, { backgroundColor: primary ? (pressed ? c.brandHover : c.brand) : c.surface, borderColor: c.border2, borderWidth: primary ? 0 : 1, opacity: disabled ? 0.6 : 1 }]}
    >
      {busy ? <ActivityIndicator color={primary ? c.onBrand : c.text} /> : <Text style={{ color: primary ? c.onBrand : c.text, fontWeight: "600", fontSize: 16 }}>{label}</Text>}
    </Pressable>
  );
}

export function Field(p: TextInputProps) {
  const c = useTheme();
  return <TextInput placeholderTextColor={c.muted} {...p} style={[s.field, { borderColor: c.border2, backgroundColor: c.surface, color: c.text, letterSpacing: 0 }, p.style]} />;
}

export function Card({ style, ...p }: ViewProps) {
  const c = useTheme();
  return <View style={[{ backgroundColor: c.surface, borderColor: c.border, borderWidth: StyleSheet.hairlineWidth, borderRadius: Radius.lg, padding: Spacing.four }, style]} {...p} />;
}

export function Empty({ title, body, action }: { title: string; body?: string; action?: { label: string; onPress: () => void } }) {
  return (
    <View style={{ padding: Spacing.six, alignItems: "center", gap: Spacing.two }}>
      <T size={16} weight="600">{title}</T>
      {body ? <T tone="text2" style={{ textAlign: "center" }}>{body}</T> : null}
      {action ? (
        <Pressable accessibilityRole="button" onPress={action.onPress} hitSlop={8} style={{ marginTop: Spacing.two, paddingHorizontal: 16, paddingVertical: 8 }}>
          <T weight="600" tone="brandText">{action.label}</T>
        </Pressable>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  btn: { height: 48, borderRadius: Radius.md, alignItems: "center", justifyContent: "center", paddingHorizontal: Spacing.four },
  field: { height: 48, borderRadius: Radius.md, borderWidth: 1, paddingHorizontal: Spacing.three, fontSize: 16 },
});
