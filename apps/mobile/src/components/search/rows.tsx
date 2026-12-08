import type { ChatMessagePayload } from "@connect/shared";
import { Pressable, Text, View, type PressableProps } from "react-native";
import { Icon } from "@/components/icon";
import { Avatar, Pill, StatusPill, taskStatusLabel, type Tone } from "@/components/kit";
import { T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { fmtDate } from "@/lib/dates";
import { useT } from "@/lib/i18n";

/**
 * Result rows for the Search screen — phone parity C3 (2026-12-09): files, people, channels, tasks and leads, the same
 * rows as the website's Search page (apps/web/src/app/(app)/search/page.tsx), with the searched words marked.
 * Shapes come from GET /api/m/search (searchEverything in packages/db/src/home).
 */

export type SearchType = "messages" | "files" | "people" | "channels" | "tasks" | "leads";
export type FileHit = { id: string; name: string; mime: string; size: number; width: number | null; height: number | null; conversationId: string; uploaderId: string | null; createdAt: string };
export type PersonHit = { id: string; name: string; email: string; title: string | null; role: string; image: string | null };
export type ChannelHit = { id: string; kind: string; name: string; topic: string | null; members: number; is_member: boolean };
export type TaskHit = { id: string; key: string; title: string; status: string; projectName: string | null; assigneeIds: string[]; completedAt: string | null };
export type LeadHit = { id: string; label: string; summary: string; status: string; receivedAt: string };
export type SearchResults = {
  types: SearchType[];
  messages: (ChatMessagePayload & { text: string })[];
  files: FileHit[];
  people: PersonHit[];
  channels: ChannelHit[];
  tasks: TaskHit[];
  leads: LeadHit[];
};

/** Text with the searched words marked (website: <mark>, warning tint). Use inside a <T>. */
export function Hl({ text, q }: { text: string; q: string }) {
  const c = useTheme();
  const words = q.trim().split(/\s+/).filter((w) => w.length > 1).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!words.length) return <>{text}</>;
  return <>{text.split(new RegExp(`(${words.join("|")})`, "gi")).map((part, i) => (i % 2 ? <Text key={i} style={{ backgroundColor: c.warnTint, color: c.text, fontWeight: "700" }}>{part}</Text> : part))}</>;
}

function Row({ children, ...p }: PressableProps & { children: React.ReactNode }) {
  const c = useTheme();
  return (
    <Pressable accessibilityRole="button" {...p}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: c.border, backgroundColor: pressed ? c.hover : "transparent" })}>
      {children}
    </Pressable>
  );
}

const isImage = (f: Pick<FileHit, "mime" | "name">) => f.mime.startsWith("image/") || /\.(png|jpe?g|gif|webp|heic)$/i.test(f.name);

/** File: icon tile, name, who shared it · where · size. */
export function FileRow({ f, q, who, where, onPress }: { f: FileHit; q: string; who: string; where: string; onPress: () => void }) {
  const c = useTheme();
  const t = useT();
  const img = isImage(f);
  return (
    <Row onPress={onPress} accessibilityLabel={t("searchAll.fileA11y", { name: f.name, where })}>
      <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: img ? c.tint : c.dangerTint, alignItems: "center", justifyContent: "center" }}>
        <Icon name={img ? "image" : "file"} size={18} color={img ? c.brandText : c.danger} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T size={14} weight="600" numberOfLines={1}><Hl text={f.name} q={q} /></T>
        <T size={12} tone="muted" numberOfLines={1}>{[who.split(" ")[0], where, t("searchAll.sizeKb", { size: Math.max(1, Math.round(f.size / 1024)) })].join(" · ")}</T>
      </View>
    </Row>
  );
}

/** Person: photo, name, job title · email (blank when they hide it). */
export function PersonRow({ p, q, onPress }: { p: PersonHit; q: string; onPress: () => void }) {
  const c = useTheme();
  const t = useT();
  const sub = [p.title, p.email].filter(Boolean).join(" · ");
  return (
    <Row onPress={onPress} accessibilityLabel={t("searchAll.personA11y", { name: p.name })}>
      <Avatar id={p.id} name={p.name} image={p.image} size={36} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T size={14} weight="600" numberOfLines={1}><Hl text={p.name} q={q} /></T>
        {sub ? <T size={12} tone="muted" numberOfLines={1}><Hl text={sub} q={q} /></T> : null}
      </View>
      <Icon name="right" size={16} color={c.muted} />
    </Row>
  );
}

/** Channel: # or lock, name, topic; members, and "Not joined" for public channels I'm not in (the chat shows Join). */
export function ChannelRow({ ch, q, onPress }: { ch: ChannelHit; q: string; onPress: () => void }) {
  const c = useTheme();
  const t = useT();
  const members = t("searchAll.members", { count: ch.members });
  return (
    <Row onPress={onPress} accessibilityLabel={t(ch.is_member ? "searchAll.channelA11y" : "searchAll.channelJoinA11y", { name: ch.name, members })}>
      <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: c.hover, alignItems: "center", justifyContent: "center" }}>
        <Icon name={ch.kind === "private" ? "lock" : "hash"} size={17} color={c.text2} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T size={14} weight="600" numberOfLines={1}><Hl text={ch.name} q={q} /></T>
        <T size={12} tone="muted" numberOfLines={1}>{ch.topic ? <>{members} · <Hl text={ch.topic} q={q} /></> : members}</T>
      </View>
      {ch.is_member ? null : <Pill label={t("searchAll.notJoined")} />}
    </Row>
  );
}

/** Task: key, title (struck through when done), project · who; status on the right. */
export function TaskRow({ tk, q, names, onPress }: { tk: TaskHit; q: string; names: (id: string) => string; onPress: () => void }) {
  const t = useT();
  const who = tk.assigneeIds.map((a) => names(a).split(" ")[0]).filter(Boolean).join(", ") || t("searchAll.unassigned");
  return (
    <Row onPress={onPress} accessibilityLabel={t("searchAll.taskA11y", { key: tk.key, title: tk.title, status: taskStatusLabel(tk.status) })}>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
          <T size={12} tone="muted" style={{ fontFamily: "Menlo" }}>{tk.key}</T>
          <T size={14} weight="600" tone={tk.completedAt ? "muted" : "text"} numberOfLines={1} style={{ flex: 1, textDecorationLine: tk.completedAt ? "line-through" : "none" }}><Hl text={tk.title} q={q} /></T>
        </View>
        <T size={12} tone="text2" numberOfLines={1}>{[tk.projectName, who].filter(Boolean).join(" · ")}</T>
      </View>
      <StatusPill status={tk.status} />
    </Row>
  );
}

const LEAD_STATUSES = ["new", "contacted", "quoted", "won", "lost"] as const;
const LEAD_TONE: Record<string, Tone> = { new: "brand", contacted: "info", quoted: "warning", won: "success", lost: "danger" };

/** Lead: LD-number, summary (customer · part · vehicle), status and when it came in. */
export function LeadRow({ l, q, onPress }: { l: LeadHit; q: string; onPress: () => void }) {
  const t = useT();
  const status = (LEAD_STATUSES as readonly string[]).includes(l.status) ? t(`leads.status.${l.status as (typeof LEAD_STATUSES)[number]}`) : l.status;
  return (
    <Row onPress={onPress} accessibilityLabel={t("searchAll.leadA11y", { label: l.label, summary: l.summary, status })}>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
          <T size={12} tone="muted" style={{ fontFamily: "Menlo" }}>{l.label}</T>
          <T size={12} tone="muted" style={{ marginLeft: "auto" }}>{fmtDate(l.receivedAt, { day: "numeric", month: "short" })}</T>
        </View>
        <T size={14} weight="600" numberOfLines={2}><Hl text={l.summary} q={q} /></T>
      </View>
      <Pill label={status} tone={LEAD_TONE[l.status] ?? "neutral"} />
    </Row>
  );
}
