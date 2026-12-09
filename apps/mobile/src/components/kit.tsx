// Small building blocks from the phone design boards (design/boards/M*.dc.html, design/generator/kit.py + p6.py):
// avatar, count badge, chip, section label, pills, priority, buttons, top bar, bottom bar, FAB.
import { Image } from "expo-image";
import { useState } from "react";
import { ActivityIndicator, Platform, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, type IconName } from "@/components/icon";
import { useTheme } from "@/hooks/use-theme";
import { usePhoto, usePhotoSource } from "@/lib/avatars";
import { fabBottomOffset, fabListClearance } from "@/lib/fab-layout";
import { useT } from "@/lib/i18n";
import { t } from "@/lib/i18n/core";

/** Largest text in fixed-height pills, chips, badges and buttons: bigger phone text sizes would be clipped (QA 2026-12-10). */
export const PILL_MAX_SCALE = 1.3;
export const initials = (n?: string | null) => (n || "?").split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

/** busy = Busy or Do not disturb (the label tells them apart); invisible = yourself only (others see offline). */
export type Presence = "online" | "away" | "busy" | "offline" | "invisible";
/** Words for a presence state, for screen readers ("Karan Mehta, online"). */
export const presenceWord = (p?: Presence | null) => (p ? t(`status.words.${p}`) : "");
/** "Karan Mehta, online" (or just the name when presence isn't known). */
export const withPresence = (name: string, p?: Presence | null) => (presenceWord(p) ? `${name}, ${presenceWord(p)}` : name);

/**
 * Person avatar with initials (colour picked from the name, as on the web) and an optional presence dot.
 * The dot's shape also tells the state (not just its colour): online = filled, away = hollow ring, busy / do not disturb = dot with a dash,
 * invisible (yourself) = hollow grey ring.
 */
export function Avatar({ id, name, size = 40, presence, ring, image }: { id?: string | null; name?: string | null; size?: number; presence?: Presence | null; ring?: string; image?: string | null }) {
  const c = useTheme();
  // Profile photo: the `image` given, else the one known for this person (lib/avatars, from the people list)
  const known = usePhoto(id);
  const photo = image === undefined ? known : image;
  const src = usePhotoSource(photo);
  const [failed, setFailed] = useState<string | null>(null);
  const showPhoto = !!src && failed !== src.uri;
  // Same order as the web avatar (apps/web/src/components/chat/chat-shell.tsx → PALETTE), from the colour tokens
  const tones: [string, string][] = [[c.tint, c.brandText], [c.successTint, c.success], [c.warnTint, c.warning], [c.infoTint, c.info], [c.dangerTint, c.danger]];
  const key = (id ?? name ?? "?").split("").reduce((a, ch) => a + ch.charCodeAt(0), 0);
  const [bg, fg] = tones[key % tones.length]!;
  const dot = presenceColor(c, presence);
  const ringColor = ring ?? c.surface;
  return (
    <View style={{ width: size, height: size }} accessible={!!dot} accessibilityLabel={dot ? withPresence(name || t("common.someone"), presence) : undefined}>
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ color: fg, fontWeight: "700", fontSize: Math.max(9, size * 0.36) }}>{initials(name)}</Text>
        {showPhoto ? (
          <Image source={src} accessibilityIgnoresInvertColors contentFit="cover" cachePolicy="memory-disk" transition={120} onError={() => setFailed(src.uri)}
            style={{ position: "absolute", top: 0, left: 0, width: size, height: size, borderRadius: size / 2 }} />
        ) : null}
      </View>
      {dot && presence ? <View style={{ position: "absolute", right: -1, bottom: -1 }}><PresenceDot presence={presence} size={Math.max(8, size * 0.32)} ring={ringColor} /></View> : null}
    </View>
  );
}

const presenceColor = (c: ReturnType<typeof useTheme>, p?: Presence | null) =>
  p === "online" ? c.online : p === "away" ? c.away : p === "busy" ? c.busy : p === "offline" || p === "invisible" ? c.offline : null;

/** The avatar's presence dot on its own (status pickers, headers). Shape tells the state: see Avatar. */
export function PresenceDot({ presence, size = 12, ring }: { presence: Presence; size?: number; ring?: string }) {
  const c = useTheme();
  const dot = presenceColor(c, presence);
  const ringColor = ring ?? c.surface;
  const hollow = presence === "away" || presence === "invisible";
  const inner = size - 4; // inside the 2 px ring
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: hollow ? ringColor : (dot ?? undefined), borderWidth: 2, borderColor: ringColor, alignItems: "center", justifyContent: "center" }}>
      {hollow ? <View style={{ width: inner, height: inner, borderRadius: inner / 2, borderWidth: Math.max(1.5, inner * 0.28), borderColor: dot ?? undefined }} /> : null}
      {presence === "busy" ? <View style={{ width: Math.max(3, inner * 0.62), height: Math.max(1.5, inner * 0.22), borderRadius: 1, backgroundColor: ringColor }} /> : null}
    </View>
  );
}

/** Unread / mention count (brand) or urgent count (danger). */
export function CountBadge({ n, tone = "brand" }: { n: number; tone?: "brand" | "danger" | "muted" }) {
  const c = useTheme();
  if (!n) return null;
  return (
    <View style={{ minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, alignItems: "center", justifyContent: "center", backgroundColor: tone === "danger" ? c.danger : tone === "muted" ? c.muted : c.brand }}>
      <Text maxFontSizeMultiplier={PILL_MAX_SCALE} style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "700" }}>{n > 99 ? "99+" : n}</Text>
    </View>
  );
}

/** Filter chip (design .chip): tint + brand text when on. */
export function Chip({ label, on, onPress, count, icon }: { label: string; on: boolean; onPress: () => void; count?: number; icon?: IconName }) {
  const c = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={count ? `${label}, ${count}` : label} onPress={onPress} hitSlop={{ top: 5, bottom: 5, left: 2, right: 2 }}
      style={{ height: 34, paddingHorizontal: 14, borderRadius: 17, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: on ? c.tint : "transparent", borderWidth: on ? 0 : 1, borderColor: c.border }}>
      {icon ? <Icon name={icon} size={15} color={on ? c.brandText : c.text2} strokeWidth={2} /> : null}
      <Text maxFontSizeMultiplier={PILL_MAX_SCALE} style={{ color: on ? c.brandText : c.text2, fontWeight: "600", fontSize: 14 }} numberOfLines={1}>{label}</Text>
      {count ? <Text maxFontSizeMultiplier={PILL_MAX_SCALE} style={{ color: on ? c.brandText : c.muted, fontSize: 12, fontWeight: "600" }}>{count}</Text> : null}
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

export type Tone = "neutral" | "brand" | "info" | "warning" | "success" | "danger";
/** Background + text colour for a pill tone (design kit.py → pill). */
export function useTone() {
  const c = useTheme();
  return (tone: Tone): [string, string] =>
    tone === "brand" ? [c.tint, c.brandText] : tone === "info" ? [c.infoTint, c.info] : tone === "warning" ? [c.warnTint, c.warning] : tone === "success" ? [c.successTint, c.success] : tone === "danger" ? [c.dangerTint, c.danger] : [c.hover, c.text2];
}

/** Small rounded label (status, due date, reply timer). */
export function Pill({ label, tone = "neutral", icon, size = 12, align = "flex-start" }: { label: string; tone?: Tone; icon?: IconName; size?: number; align?: "flex-start" | "center" }) {
  const [bg, fg] = useTone()(tone);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, height: size + 12, paddingHorizontal: 9, borderRadius: 999, backgroundColor: bg, alignSelf: align }}>
      {icon ? <Icon name={icon} size={size} color={fg} strokeWidth={2} /> : null}
      <Text maxFontSizeMultiplier={PILL_MAX_SCALE} style={{ color: fg, fontSize: size, fontWeight: "600" }} numberOfLines={1}>{label}</Text>
    </View>
  );
}

const PRIORITIES = ["urgent", "high", "medium", "low"] as const;
/** "Urgent" / "High" / "Medium" / "Low" in the person's language (null for "none" or unknown). */
export const priorityLabel = (p: string | null | undefined) => (p && (PRIORITIES as readonly string[]).includes(p) ? t(`tasks.priority.${p as (typeof PRIORITIES)[number]}`) : null);
/** Flag + "High" in the priority colour (design kit.py → prio). Nothing for "none". */
export function PriorityBadge({ priority, label = true }: { priority: string | null | undefined; label?: boolean }) {
  const c = useTheme();
  const tt = useT();
  const text = priorityLabel(priority);
  if (!priority || !text) return null;
  const col = priority === "urgent" || priority === "high" ? c.danger : priority === "medium" ? c.warning : c.muted;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }} accessibilityLabel={tt("tasks.priorityA11y", { label: text })}>
      <Icon name="flag" size={13} color={col} strokeWidth={2} />
      {label ? <Text style={{ color: col, fontSize: 12, fontWeight: "600" }}>{text}</Text> : null}
    </View>
  );
}

const STATUS_TONE: Record<string, Tone> = { todo: "neutral", in_progress: "info", in_review: "warning", blocked: "danger", done: "success" };
/** "To do" / "In progress"… in the person's language (the status itself for an unknown one). */
export const taskStatusLabel = (s: string) => (s in STATUS_TONE ? t(`tasks.status.${s as "todo"}`) : s);
export function StatusPill({ status }: { status: string }) {
  useT(); // follow the language
  return <Pill label={taskStatusLabel(status)} tone={STATUS_TONE[status] ?? "neutral"} />;
}

/** Project name with its colour square (design kit.py → proj_chip). */
export function ProjectChip({ name, color }: { name: string; color?: string | null }) {
  const c = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, height: 22, paddingHorizontal: 8, borderRadius: 6, backgroundColor: c.hover, flexShrink: 1 }}>
      <View style={{ width: 8, height: 8, borderRadius: 3, backgroundColor: color ?? c.brand }} />
      <Text maxFontSizeMultiplier={PILL_MAX_SCALE} style={{ color: c.text2, fontSize: 12, fontWeight: "600", flexShrink: 1 }} numberOfLines={1}>{name}</Text>
    </View>
  );
}

/** Icon-only button (design mib: 40 × 40, radius 12; round for the composer). */
export function IconButton({ icon, label, onPress, size = 40, color, round, filled, disabled }: { icon: IconName; label: string; onPress: () => void; size?: number; color?: string; round?: boolean; filled?: "brand" | "hover"; disabled?: boolean }) {
  const c = useTheme();
  const bg = filled === "brand" ? c.brand : filled === "hover" ? c.hover : "transparent";
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={4} onPress={onPress} disabled={disabled}
      style={({ pressed }) => ({ width: size, height: size, borderRadius: round ? size / 2 : 12, alignItems: "center", justifyContent: "center", opacity: disabled ? 0.5 : 1, backgroundColor: pressed ? (filled === "brand" ? c.brandHover : c.border) : bg })}>
      <Icon name={icon} size={Math.round(size * (filled === "brand" ? 0.45 : 0.55))} color={color ?? (filled === "brand" ? c.onBrand : c.text2)} strokeWidth={filled === "brand" ? 2 : 1.8} />
    </Pressable>
  );
}

/** Button with optional icon (design btn: primary "p", secondary "s", ghost "g"). */
export function Btn({ label, onPress, kind = "s", icon, height = 40, size = 14, flex, disabled, busy }: { label: string; onPress: () => void; kind?: "p" | "s" | "g" | "danger"; icon?: IconName; height?: number; size?: number; flex?: number; disabled?: boolean; busy?: boolean }) {
  const c = useTheme();
  const p = kind === "p";
  const fg = p ? c.onBrand : kind === "g" ? c.brandText : kind === "danger" ? c.danger : c.text;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled || !!busy, busy: !!busy }} disabled={disabled || busy} onPress={onPress}
      hitSlop={height < 44 ? { top: Math.ceil((44 - height) / 2), bottom: Math.ceil((44 - height) / 2) } : undefined}
      style={({ pressed }) => ({ flex, height, paddingHorizontal: 14, borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, opacity: disabled ? 0.55 : 1,
        backgroundColor: p ? (pressed ? c.brandHover : c.brand) : pressed ? c.hover : kind === "g" ? "transparent" : c.surface, borderWidth: p || kind === "g" ? 0 : 1, borderColor: c.border2 })}>
      {/* Busy: the label stays (invisible) so the button keeps its width; the spinner sits on top */}
      {icon ? <View style={{ opacity: busy ? 0 : 1 }}><Icon name={icon} size={size + 3} color={fg} strokeWidth={2} /></View> : null}
      {/* Longer labels (Hindi) shrink a little to fit, then end with "…" */}
      <Text maxFontSizeMultiplier={PILL_MAX_SCALE} style={{ color: fg, fontWeight: "700", fontSize: size, opacity: busy ? 0 : 1, flexShrink: 1 }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{label}</Text>

      {busy ? <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}><ActivityIndicator color={fg} /></View> : null}
    </Pressable>
  );
}

/** Lead site badge (design p8.py → site_badge): Junkyard Gold amber, Tagore Fusion green, Used Engine Transmission blue. */
export function SiteBadge({ short, size = 30 }: { short: string; size?: number }) {
  const c = useTheme();
  const bg = short === "JG" ? c.warning : short === "TF" ? c.success : short === "UE" || short === "UET" ? c.info : c.brand;
  return (
    <View accessibilityElementsHidden style={{ width: size, height: size, borderRadius: Math.round(size * 0.28), backgroundColor: bg, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: Math.round(size * 0.38) }}>{short.slice(0, 2)}</Text>
    </View>
  );
}

/** Fixed bar at the bottom of a detail screen (design: Comment + Mark done, Call + Save update). */
export function BottomBar({ children }: { children: React.ReactNode }) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  return <View style={{ flexDirection: "row", gap: 10, paddingHorizontal: 16, paddingTop: 10, paddingBottom: Math.max(insets.bottom, 10), backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.border }}>{children}</View>;
}

/** Label / value row of a detail screen (design f(k, v) / kv(k, v)). */
export function KeyValue({ label, children, width = 104, last, onPress }: { label: string; children: React.ReactNode; width?: number; last?: boolean; onPress?: () => void }) {
  const c = useTheme();
  const body = (
    <>
      <Text style={{ width, color: c.text2, fontSize: 14 }} numberOfLines={2}>{label}</Text>
      <View style={{ flex: 1, flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
        {typeof children === "string" ? <Text style={{ color: c.text, fontSize: 14, fontWeight: "500", flexShrink: 1 }}>{children}</Text> : children}
      </View>
      {onPress ? <Icon name="right" size={16} color={c.muted} /> : null}
    </>
  );
  const style = { flexDirection: "row", alignItems: "center", paddingVertical: 10, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.border, minHeight: 44 } as const;
  // Tappable rows (e.g. Assignee, Reviewer, Labels on a task) show a chevron so people can tell they can be changed
  return onPress ? (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [style, pressed ? { opacity: 0.6 } : null]}>{body}</Pressable>
  ) : (
    <View style={style}>{body}</View>
  );
}

/** Avatar + name (design kit.py → person). */
export function Person({ id, name, size = 24 }: { id?: string | null; name: string; size?: number }) {
  const c = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Avatar id={id} name={name} size={size} />
      <Text style={{ color: c.text, fontSize: 13, fontWeight: "600" }} numberOfLines={1}>{name}</Text>
    </View>
  );
}

/** Screen title row (design topbar): org tile, bold title, optional subtitle and right-hand buttons. */
export function TopBar({ title, subtitle, org, right }: { title: string; subtitle?: string; org?: string | null; right?: React.ReactNode }) {
  const c = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10, backgroundColor: c.surface }}>
      {org !== undefined ? <OrgBadge name={org} /> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color: c.text, fontSize: 26, fontWeight: "800" }} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text style={{ color: c.text2, fontSize: 12 }}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}

/** Round "+" / compose button floating above the tab bar (design FAB); `extended` = Android wide style with the label. */
/** Where the floating button sits above the screen bottom, and how much bottom padding a list needs so its last row clears it. */
export const FAB_BOTTOM = fabBottomOffset(Platform.OS);
export const FAB_CLEARANCE = fabListClearance(Platform.OS);
export function Fab({ icon, label, onPress, extended, bottom = FAB_BOTTOM }: { icon: IconName; label: string; onPress: () => void; extended?: boolean; bottom?: number }) {
  const c = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({ position: "absolute", right: 16, bottom, height: 56, minWidth: 56, paddingHorizontal: extended ? 20 : 0, borderRadius: extended ? 16 : 28, flexDirection: "row", gap: 8, backgroundColor: pressed ? c.brandHover : c.brand, alignItems: "center", justifyContent: "center", shadowColor: c.brand, shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 6 }, elevation: 6 })}>
      <Icon name={icon} size={24} color={c.onBrand} strokeWidth={2.2} />
      {extended ? <Text style={{ color: c.onBrand, fontWeight: "700", fontSize: 15 }}>{label}</Text> : null}
    </Pressable>
  );
}

/** Grouped list rows (design MYou → grp + mrow): icon, label, right text, chevron; red for Sign out. */
export function Group({ children }: { children: React.ReactNode }) {
  const c = useTheme();
  return <View style={{ marginHorizontal: 16, marginBottom: 16, borderRadius: 16, overflow: "hidden", backgroundColor: c.surface, borderWidth: 1, borderColor: c.border }}>{children}</View>;
}
export function Row({ icon, label, right, onPress, danger, last, hint }: { icon: IconName; label: string; right?: React.ReactNode; onPress: () => void; danger?: boolean; last?: boolean; hint?: string }) {
  const c = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 14, minHeight: 54, paddingHorizontal: 16, paddingVertical: hint ? 8 : 0, backgroundColor: pressed ? c.hover : "transparent", borderBottomWidth: last ? 0 : 1, borderBottomColor: c.border })}>
      <Icon name={icon} size={21} color={danger ? c.danger : c.text2} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontSize: 16, color: danger ? c.danger : c.text }} numberOfLines={2}>{label}</Text>
        {hint ? <Text style={{ fontSize: 12, color: c.text2 }}>{hint}</Text> : null}
      </View>
      {typeof right === "string" ? <Text style={{ fontSize: 14, color: c.muted, flexShrink: 1, maxWidth: "45%", textAlign: "right" }} numberOfLines={1}>{right}</Text> : right ? <View style={{ alignSelf: "center", flexDirection: "row", alignItems: "center" }}>{right}</View> : null}
      {!danger && <Icon name="right" size={17} color={c.muted} />}
    </Pressable>
  );
}
