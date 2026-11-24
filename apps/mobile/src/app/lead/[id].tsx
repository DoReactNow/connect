import { RealtimeEvent } from "@connect/shared";
import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Alert, AppState, KeyboardAvoidingView, Linking, Platform, ScrollView, View } from "react-native";
import { LeadTimer } from "@/components/lead-timer";
import { Button, Card, Field, Screen, T } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { callNumber } from "@/lib/call";
import { useMe } from "@/lib/me";
import { useRealtime } from "@/lib/realtime";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";
import { useApi } from "@/lib/use-api";

type Detail = {
  lead: { id: string; number: number; name: string | null; phone: string | null; email: string | null; state: string | null; zip: string | null; partType: string | null; vehicle: string | null; message: string | null; kind: string; status: string; timed: boolean; replyDueAt: string | null; firstReplyAt: string | null; followUpAt: string | null; assignedTo: string | null; receivedAt: string };
  source: { name: string; short: string };
  events: { id: string; type: string; at: string; actor: string | null; actorName: string | null; data: Record<string, unknown> | null }[];
  members: { id: string; name: string }[];
  canEdit: boolean;
  canManage: boolean;
};
const STATUSES: [string, string][] = [["new", "New"], ["contacted", "Contacted"], ["quoted", "Quoted"], ["won", "Won"], ["lost", "Lost"]];
const EVENT: Record<string, string> = { received: "Lead received", duplicate: "Same customer sent it again", created: "Lead received", sync_failed: "Couldn’t update the website", deleted: "Removed on the website", assigned: "Assigned", unassigned: "Unassigned", replied: "Replied", status: "Status changed", note: "Note", missed: "Missed the reply limit", follow_up: "Follow-up set", synced: "Synced to the website", site_update: "Updated on the website" };

/** Lead detail (design MLead): reply timer, Call (RingCentral / dialer / other), log reply, status, note, follow-up. */
export default function LeadDetail() {
  const { id, call } = useLocalSearchParams<{ id: string; call?: string }>();
  const c = useTheme();
  const { me } = useMe();
  const { data, reload, refresh, error } = useApi<Detail>(`/api/leads/${id}`);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const askedLog = useRef(false);
  useRealtime<{ leadId?: string }>(RealtimeEvent.LeadChanged, (p) => {
    if (!p?.leadId || p.leadId === id) void refresh();
  });
  const tz = me?.timezone ?? "Asia/Kolkata";
  const fmt = (iso: string) => new Date(iso).toLocaleString("en-IN", { timeZone: tz, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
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

  if (error) return <Screen><Stack.Screen options={{ headerShown: true, title: "Lead" }} /><View style={{ padding: Spacing.five }}><T>{error}</T></View></Screen>;
  if (!lead || !data) return <Screen><Stack.Screen options={{ headerShown: true, title: "Lead" }} /></Screen>;
  const followUps: [string, () => Date | null][] = [
    ["In 1 hour", () => new Date(Date.now() + 3600_000)],
    ["In 3 hours", () => new Date(Date.now() + 3 * 3600_000)],
    ["Tomorrow, same time", () => new Date(Date.now() + 86400_000)],
    ["Clear follow-up", () => null],
  ];
  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: `LD-${lead.number}` }} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={100}>
        <ScrollView contentContainerStyle={{ padding: Spacing.four, gap: Spacing.four }}>
          <Card style={{ gap: Spacing.two }}>
            <T tone="muted" size={13}>{data.source.name} · {lead.kind.replace("_", " ")} · {fmt(lead.receivedAt)}</T>
            <T size={22} weight="700">{lead.name || "Customer"}{lead.state ? ` (${lead.state})` : ""}</T>
            {(lead.vehicle || lead.partType) && <T size={16}>{[lead.vehicle, lead.partType].filter(Boolean).join(" · ")}</T>}
            {lead.message && <T tone="text2">“{lead.message}”</T>}
            {lead.timed && <LeadTimer dueAt={lead.replyDueAt} repliedAt={lead.firstReplyAt} size={16} />}
            <T tone="text2" size={14}>Status: {STATUSES.find(([k]) => k === lead.status)?.[1] ?? lead.status}{lead.followUpAt ? ` · Follow up ${fmt(lead.followUpAt)}` : ""}</T>
          </Card>

          {data.canEdit ? (
            <View style={{ gap: Spacing.two }}>
              {lead.phone && <Button label={`Call ${lead.phone}`} onPress={() => void callNumber(lead.phone!, afterCall)} />}
              <View style={{ flexDirection: "row", gap: Spacing.two }}>
                {lead.phone && <View style={{ flex: 1 }}><Button kind="secondary" label="Text" onPress={() => void Linking.openURL(`sms:${lead.phone}`)} /></View>}
                {lead.email && <View style={{ flex: 1 }}><Button kind="secondary" label="Email" onPress={() => void Linking.openURL(`mailto:${lead.email}`)} /></View>}
              </View>
              {!lead.firstReplyAt && (
                <View style={{ flexDirection: "row", gap: Spacing.two }}>
                  <View style={{ flex: 1 }}><Button kind="secondary" busy={busy} label="I called" onPress={() => void act(() => rpc("lead.logReply", id, "call"), "Logged — timer stopped")} /></View>
                  <View style={{ flex: 1 }}><Button kind="secondary" busy={busy} label="I texted" onPress={() => void act(() => rpc("lead.logReply", id, "sms"), "Logged — timer stopped")} /></View>
                </View>
              )}
              <View style={{ flexDirection: "row", gap: Spacing.two }}>
                <View style={{ flex: 1 }}><Button kind="secondary" label="Status…" onPress={() => showSheet("Status", STATUSES.map(([k, l]) => ({ label: l, onPress: () => void act(() => rpc("lead.update", id, { status: k })) })))} /></View>
                <View style={{ flex: 1 }}><Button kind="secondary" label="Follow up…" onPress={() => showSheet("Follow up", followUps.map(([l, f]) => ({ label: l, onPress: () => void act(() => rpc("lead.update", id, { followUpAt: f()?.toISOString() ?? null })) })))} /></View>
              </View>
              {data.canManage && (
                <Button kind="secondary" label="Assign…" onPress={() => showSheet("Assign to", [...data.members.map((m) => ({ label: m.name, onPress: () => void act(() => rpc("lead.assign", id, m.id)) })), { label: "Unassign", destructive: true, onPress: () => void act(() => rpc("lead.assign", id, null)) }])} />
              )}
              <Field accessibilityLabel="Add a note" placeholder="Add a note (e.g. quoted $1,450)" value={note} onChangeText={setNote} multiline style={{ height: 80, paddingTop: 12 }} />
              <Button kind="secondary" busy={busy} disabled={!note.trim()} label="Save note" onPress={() => void act(async () => { await rpc("lead.update", id, { note }); setNote(""); })} />
            </View>
          ) : (
            <T tone="text2">Only the assigned salesperson or a manager can update this lead.</T>
          )}

          <View style={{ gap: Spacing.two }}>
            <T size={16} weight="700">History</T>
            {data.events.slice().reverse().map((e) => (
              <View key={e.id} style={{ borderLeftWidth: 2, borderColor: c.border2, paddingLeft: Spacing.three, gap: 2 }}>
                <T size={14} weight="600">{EVENT[e.type] ?? e.type}{e.type === "note" && e.data?.text ? `: ${String(e.data.text)}` : ""}</T>
                <T tone="muted" size={12}>{fmt(e.at)}{e.actorName || e.actor ? ` · ${e.actorName ?? e.actor}` : ""}</T>
              </View>
            ))}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
