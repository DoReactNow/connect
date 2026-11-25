import { RealtimeEvent } from "@connect/shared";
import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Alert, AppState, Linking, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { BottomBar, Btn, Chip, IconButton, KeyValue, Pill, SiteBadge, type Tone } from "@/components/kit";
import { LeadTimerPill } from "@/components/lead-timer";
import { DetailSkeleton, Empty, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { callNumber } from "@/lib/call";
import { useMe } from "@/lib/me";
import { useRealtime } from "@/lib/realtime";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";
import { customerTime } from "@/lib/us-time";
import { useApi } from "@/lib/use-api";
import { fmtDateTime, fmtTime } from "@/lib/dates";
import { KeyboardLift } from "@/components/keyboard-lift";

type Detail = {
  lead: { id: string; number: number; name: string | null; phone: string | null; email: string | null; state: string | null; zip: string | null; partType: string | null; vehicle: string | null; message: string | null; kind: string; status: string; timed: boolean; replyDueAt: string | null; firstReplyAt: string | null; followUpAt: string | null; assignedTo: string | null; receivedAt: string };
  source: { name: string; short: string };
  events: { id: string; type: string; at: string; actor: string | null; actorName: string | null; data: Record<string, unknown> | null }[];
  members: { id: string; name: string }[];
  canEdit: boolean;
  canManage: boolean;
};
const STATUSES: [string, string, Tone][] = [["new", "New", "brand"], ["contacted", "Contacted", "info"], ["quoted", "Quoted", "warning"], ["won", "Won", "success"], ["lost", "Lost", "danger"]];
const EVENT: Record<string, string> = { received: "Lead received", duplicate: "Same customer sent it again", created: "Lead received", sync_failed: "Couldn’t update the website", deleted: "Removed on the website", assigned: "Assigned", unassigned: "Unassigned", replied: "Replied", status: "Status changed", note: "Note", missed: "Missed the reply limit", follow_up: "Follow-up set", synced: "Synced to the website", site_update: "Updated on the website" };

/**
 * Lead detail (design MLead): site badge + customer name, reply timer and status side by side, Part / Vehicle /
 * Location (with the customer's local time) / Phone / Note rows, one-tap status chips + note, and a fixed
 * Call + Save update bar. Text, Email, "I called / I texted", Follow up and Assign are under More (…).
 */
export default function LeadDetail() {
  const { id, call } = useLocalSearchParams<{ id: string; call?: string }>();
  const c = useTheme();
  const { me } = useMe();
  const { data, reload, refresh, error } = useApi<Detail>(`/api/leads/${id}`);
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const askedLog = useRef(false);
  useRealtime<{ id?: string }>(RealtimeEvent.LeadChanged, (p) => {
    if (!p?.id || p.id === id) void refresh(); // the server sends { id } — only reload for this lead
  });
  const tz = me?.timezone ?? "Asia/Kolkata";
  const fmt = (iso: string) => fmtDateTime(iso, { day: "numeric", month: "short" }, tz);
  const timeOnly = (iso: string) => fmtTime(iso, tz);
  // "8:06 AM" for today's leads; older ones get the date too ("24 Nov at 8:06 AM") so they don't look new
  const dayOf = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d);
  const receivedLabel = (iso: string) => (dayOf(new Date(iso)) === dayOf(new Date()) ? timeOnly(iso) : fmt(iso));
  const act = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      await reload();
      if (ok) Alert.alert(ok);
    } catch (e) {
      Alert.alert("Couldn't do that", e instanceof Error ? e.message : "Try again");
    } finally {
      setBusy(false);
    }
  };
  // After a call, ask once to log it as the reply (stops the reply-limit timer).
  const afterCall = () => {
    askedLog.current = false;
    const sub = AppState.addEventListener("change", (st) => {
      if (st !== "active" || askedLog.current) return;
      askedLog.current = true;
      sub.remove();
      Alert.alert("Log this call?", "Counts as your reply to the customer.", [{ text: "Not now", style: "cancel" }, { text: "Log call", onPress: () => void act(() => rpc("lead.logReply", id, "call")) }]);
    });
  };
  const lead = data?.lead;
  useEffect(() => {
    if (call === "1" && lead?.phone && data?.canEdit) void callNumber(lead.phone, afterCall);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [call, lead?.phone]);

  if (error && !data) {
    const gone = /not found|deleted or moved/i.test(error);
    return (
      <Screen>
        <Stack.Screen options={{ headerShown: true, title: "Lead" }} />
        <Empty title={gone ? "This lead was deleted or isn’t shared with you." : "Couldn't load this lead"} body={gone ? undefined : error} action={gone ? undefined : { label: "Try again", onPress: () => void reload() }} />
      </Screen>
    );
  }
  if (!lead || !data) return <Screen><Stack.Screen options={{ headerShown: true, title: "Lead" }} /><DetailSkeleton label="Loading lead" /></Screen>;
  const picked = status ?? lead.status;
  const changed = picked !== lead.status || !!note.trim();
  const followUps: [string, () => Date | null][] = [
    ["In 1 hour", () => new Date(Date.now() + 3600_000)],
    ["In 3 hours", () => new Date(Date.now() + 3 * 3600_000)],
    ["Tomorrow, same time", () => new Date(Date.now() + 86400_000)],
    ["Clear follow-up", () => null],
  ];
  const more = () =>
    showSheet(`LD-${lead.number}`, [
      ...(lead.phone && data.canEdit ? [{ label: "Text the customer", icon: "chat" as const, onPress: () => void Linking.openURL(`sms:${lead.phone}`) }] : []),
      ...(lead.email && data.canEdit ? [{ label: "Email the customer", icon: "mail" as const, onPress: () => void Linking.openURL(`mailto:${lead.email}`) }] : []),
      ...(data.canEdit && !lead.firstReplyAt
        ? [
            { label: "I called", icon: "call" as const, hint: "Stops the reply timer", onPress: () => void act(() => rpc("lead.logReply", id, "call"), "Logged — timer stopped") },
            { label: "I texted", icon: "chat" as const, hint: "Stops the reply timer", onPress: () => void act(() => rpc("lead.logReply", id, "sms"), "Logged — timer stopped") },
          ]
        : []),
      ...(data.canEdit ? [{ label: "Follow up…", icon: "clock" as const, right: lead.followUpAt ? fmt(lead.followUpAt) : undefined, onPress: () => showSheet("Follow up", followUps.map(([l, f]) => ({ label: l, onPress: () => void act(() => rpc("lead.update", id, { followUpAt: f()?.toISOString() ?? null })) }))) }] : []),
      ...(data.canManage ? [{ label: "Assign…", icon: "userplus" as const, onPress: () => showSheet("Assign to", [...data.members.map((m) => ({ label: m.name, checked: m.id === lead.assignedTo, onPress: () => void act(() => rpc("lead.assign", id, m.id)) })), { label: "Unassign", destructive: true, onPress: () => void act(() => rpc("lead.assign", id, null)) }]) }] : []),
    ]);
  const save = () =>
    void act(async () => {
      await rpc("lead.update", id, { ...(picked !== lead.status ? { status: picked } : {}), ...(note.trim() ? { note } : {}) });
      setNote("");
      setStatus(null);
    });
  const local = customerTime(lead.state);
  const location = [[lead.zip, lead.state].filter(Boolean).join(" "), local].filter(Boolean).join(" · ");
  const st = STATUSES.find(([k]) => k === lead.status);
  return (
    <Screen style={{ backgroundColor: c.surface }}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: `LD-${lead.number}`,
          headerTitle: () => <T size={13} tone="text2" style={{ fontFamily: "Menlo" }}>LD-{lead.number}</T>,
          headerRight: () => <IconButton icon="more" label="More" onPress={more} />,
        }}
      />
      <KeyboardLift iosOffset={100}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 4, paddingBottom: 20 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <SiteBadge short={data.source.short} size={44} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: c.text, fontSize: 22, lineHeight: 28, fontWeight: "800" }} numberOfLines={2}>{lead.name || "Customer"}</Text>
              <T size={13} tone="text2">{data.source.name} · {receivedLabel(lead.receivedAt)}{lead.kind && lead.kind !== "quote" ? ` · ${lead.kind.replace("_", " ")}` : ""}</T>
            </View>
          </View>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 12, marginBottom: 4, flexWrap: "wrap" }}>
            {lead.timed ? <LeadTimerPill dueAt={lead.replyDueAt} repliedAt={lead.firstReplyAt} receivedAt={lead.receivedAt} /> : null}
            {st ? <Pill label={st[1]} tone={st[2]} /> : <Pill label={lead.status} />}
            {lead.followUpAt ? <Pill icon="clock" label={`Follow up ${fmt(lead.followUpAt)}`} /> : null}
          </View>
          {lead.partType ? <KeyValue label="Part" width={96}>{lead.partType}</KeyValue> : null}
          {lead.vehicle ? <KeyValue label="Vehicle" width={96}>{lead.vehicle}</KeyValue> : null}
          {location ? <KeyValue label="Location" width={96}>{location}</KeyValue> : null}
          {lead.phone ? (
            <KeyValue label="Phone" width={96}>
              <Pressable accessibilityRole="link" onPress={() => data.canEdit && void callNumber(lead.phone!, afterCall)}><T size={14} weight="600" tone="brandText">{lead.phone}</T></Pressable>
            </KeyValue>
          ) : null}
          {lead.email ? (
            <KeyValue label="Email" width={96}>
              <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(`mailto:${lead.email}`)}><T size={14} weight="600" tone="brandText" numberOfLines={1}>{lead.email}</T></Pressable>
            </KeyValue>
          ) : null}
          {lead.message ? <KeyValue label="Note" width={96} last>{`“${lead.message}”`}</KeyValue> : null}

          {data.canEdit ? (
            <>
              <T size={15} weight="700" style={{ marginTop: 18, marginBottom: 10 }}>Update response</T>
              <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {STATUSES.map(([k, l]) => <Chip key={k} label={l} on={picked === k} onPress={() => setStatus(k)} />)}
              </View>
              <TextInput accessibilityLabel="Note" placeholder="What did the customer say?" placeholderTextColor={c.muted} value={note} onChangeText={setNote} multiline
                style={{ marginTop: 12, minHeight: 80, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 10, borderRadius: 12, borderWidth: 1, borderColor: c.border2, backgroundColor: c.surface, color: c.text, fontSize: 15, lineHeight: 21, textAlignVertical: "top", letterSpacing: 0 }} />
            </>
          ) : (
            <T tone="text2" style={{ marginTop: 16 }}>Only the assigned salesperson or a manager can update this lead.</T>
          )}

          <T size={15} weight="700" style={{ marginTop: 20, marginBottom: 8 }}>History</T>
          {data.events.slice().reverse().map((e) => (
            <View key={e.id} style={{ borderLeftWidth: 2, borderColor: c.border2, paddingLeft: 12, paddingVertical: 4, gap: 2 }}>
              <T size={14} weight="600">{EVENT[e.type] ?? e.type}{e.type === "note" && e.data?.text ? `: ${String(e.data.text)}` : ""}</T>
              <T tone="muted" size={12}>{fmt(e.at)}{e.actorName || e.actor ? ` · ${e.actorName ?? e.actor}` : ""}</T>
            </View>
          ))}
        </ScrollView>
        {data.canEdit && (
          <BottomBar>
            {lead.phone ? <Btn label="Call" icon="call" height={48} size={15} flex={1} onPress={() => void callNumber(lead.phone!, afterCall)} /> : null}
            <Btn label="Save update" kind="p" icon="check" height={48} size={15} flex={1.6} busy={busy} disabled={!changed} onPress={save} />
          </BottomBar>
        )}
      </KeyboardLift>
    </Screen>
  );
}
