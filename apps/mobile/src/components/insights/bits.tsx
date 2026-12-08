// Small shared pieces of the leads dashboard and the team dashboard — phone parity C4 (2026-12-09): the chart icon,
// reply-time / "5 min ago" wording, the period switch, KPI tiles, section cards and stat chips.
import { Image } from "expo-image";
import { Pressable, View } from "react-native";
import { useTone, type Tone } from "@/components/kit";
import { Card, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import type { TFn } from "@/lib/i18n/core";

// Lucide "chart-column" in the same line style as components/icon.tsx (not in that set; kept here so it ships over the air)
const CHART = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v16a2 2 0 0 0 2 2h16"></path><path d="M18 17V9"></path><path d="M13 17V5"></path><path d="M8 17v-3"></path></svg>`;
export function ChartIcon({ size = 20, color }: { size?: number; color: string }) {
  return <Image source={{ uri: `data:image/svg+xml;base64,${btoa(CHART)}` }} style={{ width: size, height: size }} tintColor={color} contentFit="contain" accessibilityElementsHidden importantForAccessibility="no" />;
}

/** Reply time like the website's fmtDuration (apps/web/src/lib/lead-stats.ts): "45s", "3m 05s", "—". */
export function fmtDuration(secs: number | null | undefined) {
  if (secs == null) return "—";
  const s = Math.round(secs);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}

/** "just now" / "5 min ago" / "3 h ago" / "2 d ago" (website team dashboard → ago). */
export function agoText(iso: string, now: number, t: TFn) {
  const m = Math.round((now - Date.parse(iso)) / 60000);
  return m < 2 ? t("insights.team.justNow") : m < 60 ? t("insights.team.minAgo", { n: m }) : m < 1440 ? t("insights.team.hAgo", { n: Math.round(m / 60) }) : t("insights.team.dAgo", { n: Math.round(m / 1440) });
}

/** Segmented switch (same look as the task dashboard's period switch). */
export function Segment<K extends string>({ value, options, onChange, label }: { value: K; options: [K, string][]; onChange: (k: K) => void; label: string }) {
  const c = useTheme();
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} style={{ flexDirection: "row", padding: 3, borderRadius: 12, backgroundColor: c.hover }}>
      {options.map(([k, text]) => (
        <Pressable key={k} onPress={() => onChange(k)} accessibilityRole="tab" accessibilityState={{ selected: value === k }} style={{ flex: 1, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 4, backgroundColor: value === k ? c.surface : "transparent" }}>
          <T size={14} weight="600" tone={value === k ? "text" : "text2"} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{text}</T>
        </Pressable>
      ))}
    </View>
  );
}

/** Small rounded label under a KPI number (website subPill). */
export function SubPill({ tone, text }: { tone: Tone; text: string }) {
  const [bg, fg] = useTone()(tone);
  if (!text) return null;
  return (
    <View style={{ alignSelf: "flex-start", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: bg }}>
      <T size={11} weight="700" style={{ color: fg, fontVariant: ["tabular-nums"] }} numberOfLines={2}>{text}</T>
    </View>
  );
}

/** KPI tile, two per row. */
export function Tile({ label, value, danger, success, children }: { label: string; value: string; danger?: boolean; success?: boolean; children?: React.ReactNode }) {
  return (
    <Card style={{ flexGrow: 1, flexBasis: "45%", padding: 14, gap: 6 }} accessible accessibilityLabel={`${label}: ${value}`}>
      <T size={13} weight="600" tone="text2" numberOfLines={2}>{label}</T>
      <T size={28} weight="700" tone={danger ? "danger" : success ? "success" : "text"} style={{ fontVariant: ["tabular-nums"] }}>{value}</T>
      {children}
    </Card>
  );
}

/** Card with a bold heading (and something on the right of it). */
export function Section({ title, right, children, flush }: { title: string; right?: React.ReactNode; children: React.ReactNode; flush?: boolean }) {
  return (
    <Card style={{ gap: 10, ...(flush ? { paddingHorizontal: 0, paddingBottom: 6 } : null) }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: flush ? 16 : 0 }}>
        <T size={16} weight="700" accessibilityRole="header" style={{ flex: 1 }}>{title}</T>
        {right}
      </View>
      {children}
    </Card>
  );
}

/** Colour square + word (chart legend). */
export function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color }} />
      <T size={12} tone="text2">{label}</T>
    </View>
  );
}

/** Small stat chip on a person row ("3 open", "2 overdue" in red). */
export function StatChip({ text, tone = "neutral" }: { text: string; tone?: Tone }) {
  const [bg, fg] = useTone()(tone);
  return (
    <View style={{ height: 22, justifyContent: "center", borderRadius: 999, paddingHorizontal: 8, backgroundColor: bg }}>
      <T size={12} weight="600" style={{ color: fg, fontVariant: ["tabular-nums"] }} numberOfLines={1}>{text}</T>
    </View>
  );
}
