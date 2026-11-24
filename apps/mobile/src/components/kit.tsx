// Small building blocks from the phone design boards (design/boards/M*.dc.html): avatar, count badge, chip, section label.
import { Pressable, Text, View } from "react-native";
import { useTheme } from "@/hooks/use-theme";

export const initials = (n?: string | null) => (n || "?").split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

/** Person avatar with initials (colour picked from the name, as on the web) and an optional presence dot. */
export function Avatar({ id, name, size = 40, presence }: { id?: string | null; name?: string | null; size?: number; presence?: "online" | "away" | "busy" | "offline" | null }) {
  const c = useTheme();
  // Same order as the web avatar (apps/web/src/components/chat/chat-shell.tsx → PALETTE), from the colour tokens
  const tones: [string, string][] = [[c.tint, c.brandText], [c.successTint, c.success], [c.warnTint, c.warning], [c.infoTint, c.info], [c.dangerTint, c.danger]];
  const key = (id ?? name ?? "?").split("").reduce((a, ch) => a + ch.charCodeAt(0), 0);
  const [bg, fg] = tones[key % tones.length]!;
  const dot = presence === "online" ? c.online : presence === "away" ? c.away : presence === "busy" ? c.busy : presence === "offline" ? c.offline : null;
  return (
    <View style={{ width: size, height: size }}>
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ color: fg, fontWeight: "700", fontSize: Math.max(10, size * 0.36) }}>{initials(name)}</Text>
      </View>
      {dot && <View style={{ position: "absolute", right: -1, bottom: -1, width: size * 0.32, height: size * 0.32, borderRadius: size, backgroundColor: dot, borderWidth: 2, borderColor: c.surface }} />}
    </View>
  );
}

/** Unread / mention count (brand) or urgent count (danger). */
export function CountBadge({ n, tone = "brand" }: { n: number; tone?: "brand" | "danger" | "muted" }) {
  const c = useTheme();
  if (!n) return null;
  return (
    <View style={{ minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, alignItems: "center", justifyContent: "center", backgroundColor: tone === "danger" ? c.danger : tone === "muted" ? c.muted : c.brand }}>
      <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "700" }}>{n > 99 ? "99+" : n}</Text>
    </View>
  );
}

/** Filter chip (design .chip): tint + brand text when on. */
export function Chip({ label, on, onPress, count }: { label: string; on: boolean; onPress: () => void; count?: number }) {
  const c = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress}
      style={{ height: 34, paddingHorizontal: 14, borderRadius: 17, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: on ? c.tint : "transparent", borderWidth: on ? 0 : 1, borderColor: c.border }}>
      <Text style={{ color: on ? c.brandText : c.text2, fontWeight: "600", fontSize: 14 }}>{label}</Text>
      {count ? <Text style={{ color: on ? c.brandText : c.muted, fontSize: 12, fontWeight: "600" }}>{count}</Text> : null}
    </Pressable>
  );
}

/** "CHANNELS" / "DIRECT MESSAGES" section label. */
export function SectionLabel({ children }: { children: string }) {
  const c = useTheme();
  return <Text style={{ color: c.text2, fontSize: 12, fontWeight: "700", letterSpacing: 0.6, textTransform: "uppercase", paddingHorizontal: 16, paddingTop: 18, paddingBottom: 6 }}>{children}</Text>;
}

/** The organisation square (design: "JD" tile left of the screen title). */
export function OrgBadge({ name, size = 34 }: { name?: string | null; size?: number }) {
  const c = useTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.3, backgroundColor: c.brand, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: c.onBrand, fontWeight: "800", fontSize: size * 0.4 }}>{initials(name)}</Text>
    </View>
  );
}
