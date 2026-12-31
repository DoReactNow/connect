import { RealtimeEvent } from "@connect/shared";
import { hideImpliedReplies } from "@connect/shared/lead-history";
import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Alert, AppState, Keyboard, Linking, Pressable, ScrollView, Text, TextInput, View, type ScrollViewInstance } from "react-native";
import { BottomBar, Btn, Chip, IconButton, KeyValue, Pill, SiteBadge, type Tone } from "@/components/kit";
import { LeadCallPanel, type LeadCall } from "@/components/lead-call";
import { LeadTextBox, LeadTextsList, LeadTextsNeed, useLeadTexts, type LeadTexts } from "@/components/lead-texts";
import { Segment } from "@/components/insights/bits";
import { LeadTimerPill } from "@/components/lead-timer";
import { DetailSkeleton, Empty, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { callNumber } from "@/lib/call";
import { buildAssignItems, type AssignableMember } from "@/lib/lead-assign";
import { useMe } from "@/lib/me";
import { useRealtime } from "@/lib/realtime";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";
import { customerTime } from "@/lib/us-time";
import { useApi } from "@/lib/use-api";
import { badgesChanged } from "@/lib/badges";
import { fmtDateTime, fmtTime, localToIso, withZone } from "@/lib/dates";
import { pickScheduleTime } from "@/components/chat/round2";
import { KeyboardLift } from "@/components/keyboard-lift";
import { useT, type TKey } from "@/lib/i18n";

type Detail = {
  lead: { id: string; number: number; name: string | null; phone: string | null; email: string | null; state: string | null; zip: string | null; partType: string | null; vehicle: string | null; productUrl: string | null; message: string | null; kind: string; status: string; timed: boolean; replyDueAt: string | null; firstReplyAt: string | null; followUpAt: string | null; assignedTo: string | null; receivedAt: string };
  source: { name: string; short: string };
  events: { id: string; type: string; at: string; actor: string | null; actorName: string | null; data: Record<string, unknown> | null }[];
  members: AssignableMember[];
  call?: LeadCall | null; // tap to call (null = switched off, or the customer already has a reply)
  newText?: boolean; // the customer's newest text was unread
  texts?: LeadTexts | null; // text chat (null = texting is off for this website)
  canEdit: boolean;
  canManage: boolean;
};
type Tab = "texts" | "details" | "history";
const STATUSES: [string, TKey, Tone][] = [["new", "leads.status.new", "brand"], ["contacted", "leads.status.contacted", "info"], ["quoted", "leads.status.quoted", "warning"], ["won", "leads.status.won", "success"], ["lost", "leads.status.lost", "danger"]];
const EVENTS = ["received", "duplicate", "created", "sync_failed", "deleted", "assigned", "unassigned", "replied", "call", "text", "status", "note", "missed", "follow_up", "synced", "site_update"];

/**
 * Lead detail (design MLead): site badge + customer name, reply timer and status side by side, Part / Vehicle /
 * Location (with the customer's local time) / Phone / Note rows, one-tap status chips + note, and a fixed
 * Call + Save update bar. While the reply timer runs, "I called / I texted" sit right under it (QA 2026-12-09: a note
 * alone doesn't stop the timer, and they were hidden under More). Text, Email, Follow up and Assign are under More (…).
 */
export default function LeadDetail() {
  const { id, call } = useLocalSearchParams<{ id: string; call?: string }>();
  const c = useTheme();
  const t = useT();
  const eventLabel = (type: string) => (EVENTS.includes(type) ? t(`lead.events.${type as "note"}`) : type);
  const { me } = useMe();
  const { data, reload, refresh, error } = useApi<Detail>(`/api/leads/${id}`);
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const askedLog = useRef(false);
  const scroller = useRef<ScrollViewInstance>(null);
  const [saved, setSaved] = useState(false);
  useRealtime<{ id?: string }>(RealtimeEvent.LeadChanged, (p) => {
    if (!p?.id || p.id === id) void refresh(); // the server sends { id } — only reload for this lead
  });
  const tz = me?.timezone ?? "Asia/Kolkata";
  // Lead times use the profile time zone; the zone is named when it isn't the phone's own clock ("1:00 PM CST").
  const fmt = (iso: string) => withZone(fmtDateTime(iso, { day: "numeric", month: "short" }, tz), tz);
  const timeOnly = (iso: string) => withZone(fmtTime(iso, tz), tz);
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
      Alert.alert(t("common.couldntDoThat"), e instanceof Error ? e.message : t("common.tryAgain"));
    } finally {
      setBusy(false);
    }
  };
  // After a call, ask once to log it as the reply (stops the reply-limit timer).
  // Only after a real trip to the calling app (the app went to the background and came back) — cancelling iPhone's
  // "Call …?" question only makes the app inactive for a moment (QA 2026-12-10). Stops listening when the screen closes.
  const callWatch = useRef<{ remove: () => void } | null>(null);
  useEffect(() => () => callWatch.current?.remove(), []);
  const afterCall = () => {
    askedLog.current = false;
    callWatch.current?.remove();
    let wentAway = false;
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "background") wentAway = true;
      if (st !== "active" || !wentAway || askedLog.current) return;
      askedLog.current = true;
      sub.remove();
      callWatch.current = null;
      if (tapOn.current) return; // tap to call: the call panel already asks how it went
      Alert.alert(t("lead.logCallAsk"), t("lead.logCallBody"), [{ text: t("lead.notNow"), style: "cancel" }, { text: t("lead.logCall"), onPress: () => void act(() => rpc("lead.logReply", id, "call")) }]);
    });
    callWatch.current = sub;
  };
  const lead = data?.lead;
  const chat = useLeadTexts(id, data?.texts, reload);
  // Tabs (2026-12-30): Texts / Details / History. A customer waiting for a person opens on the texts; the choice is made
  // once, so answering them doesn't throw you out of the chat.
  const [tab, setTab] = useState<Tab | null>(null);
  if (data && tab === null) setTab(data.texts && (data.texts.handOff || data.newText) ? "texts" : "details");
  const shownTab: Tab = tab === "texts" && !data?.texts ? "details" : (tab ?? "details");
  const texted = chat.data?.messages.length ?? 0;
  // The newest text is at the bottom: go there when the tab opens and when a text comes in
  useEffect(() => {
    if (shownTab !== "texts" || !texted) return;
    const i = setTimeout(() => scroller.current?.scrollToEnd({ animated: false }), 80);
    return () => clearTimeout(i);
  }, [shownTab, texted]);
  // …and when the keyboard has opened, or it would cover the text being answered (Details: the note box, also last)
  useEffect(() => {
    if (shownTab === "history") return;
    const sub = Keyboard.addListener("keyboardDidShow", () => setTimeout(() => scroller.current?.scrollToEnd({ animated: true }), 60));
    return () => sub.remove();
  }, [shownTab]);
  // Opening the lead marks it seen on the server: update the Leads tab badge
  useEffect(() => {
    if (lead?.id) badgesChanged();
  }, [lead?.id]);
  // Tap to call: "Call" on the alert is the tap, so it shows the number and starts the timer (once)
  const tapOn = useRef(false);
  const autoStarted = useRef(false);
  useEffect(() => {
    tapOn.current = !!data?.call;
  }, [data?.call]);
  useEffect(() => {
    if (call !== "1" || !data || autoStarted.current) return;
    if (data.call) {
      autoStarted.current = true;
      if (data.canEdit && !data.call.dueAt) setTimeout(() => void act(() => rpc("lead.callStart", id)), 0);
    } else if (lead?.phone && data.canEdit) {
      autoStarted.current = true;
      void callNumber(lead.phone, afterCall);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [call, !!data, lead?.phone]);

  if (error && !data) {
    const gone = /not found|deleted or moved/i.test(error);
    return (
      <Screen>
        <Stack.Screen options={{ headerShown: true, title: t("lead.title") }} />
        <Empty title={gone ? t("lead.gone") : t("lead.couldntLoad")} body={gone ? undefined : error} action={gone ? undefined : { label: t("common.tryAgain"), onPress: () => void reload() }} />
      </Screen>
    );
  }
  if (!lead || !data) return <Screen><Stack.Screen options={{ headerShown: true, title: t("lead.title") }} /><DetailSkeleton label={t("lead.loading")} /></Screen>;
  const picked = status ?? lead.status;
  const changed = picked !== lead.status || !!note.trim();
  const followUps: [string, () => Date | null][] = [
    [t("lead.in1h"), () => new Date(Date.now() + 3600_000)],
    [t("lead.in3h"), () => new Date(Date.now() + 3 * 3600_000)],
    [t("lead.tomorrowSame"), () => new Date(Date.now() + 86400_000)],
    [t("lead.clearFollowUp"), () => null],
  ];
  const customFollowUp = () =>
    pickScheduleTime((w) => void act(() => rpc("lead.update", id, { followUpAt: localToIso(w, tz) })), t("lead.followUp"), { action: t("lead.followUp") });
  const more = () =>
    showSheet(`LD-${lead.number}`, [
      ...(lead.phone && data.canEdit ? [{ label: t("lead.textCustomer"), icon: "chat" as const, onPress: () => void Linking.openURL(`sms:${lead.phone}`) }] : []),
      ...(lead.email && data.canEdit ? [{ label: t("lead.emailCustomer"), icon: "mail" as const, onPress: () => void Linking.openURL(`mailto:${lead.email}`) }] : []),
      ...(data.canEdit && !lead.firstReplyAt && (data.call ? data.canManage : !timerRunning)
        ? [
            { label: t("lead.iCalled"), icon: "call" as const, hint: t("lead.stopsTimer"), onPress: () => void act(() => rpc("lead.logReply", id, "call"), t("lead.loggedStopped")) },
            { label: t("lead.iTexted"), icon: "chat" as const, hint: t("lead.stopsTimer"), onPress: () => void act(() => rpc("lead.logReply", id, "sms"), t("lead.loggedStopped")) },
          ]
        : []),
      ...(data.canEdit ? [{ label: t("lead.followUpDots"), icon: "clock" as const, right: lead.followUpAt ? fmt(lead.followUpAt) : undefined, onPress: () => showSheet(t("lead.followUp"), [...followUps.map(([l, f]) => ({ label: l, onPress: () => void act(() => rpc("lead.update", id, { followUpAt: f()?.toISOString() ?? null })) })), { label: t("time.pickDateTime"), icon: "calendar" as const, onPress: customFollowUp }]) }] : []),
      ...(data.canManage
        ? [
            {
              label: t("lead.assignDots"),
              icon: "userplus" as const,
              onPress: () =>
                showSheet(
                  t("lead.assignTo"),
                  buildAssignItems(data.members, lead.assignedTo, {
                    unassignLabel: t("lead.unassign"),
                    fallbackLabel: t("common.someone"),
                    onSelect: (userId) => void act(() => rpc("lead.assign", id, userId)),
                  }),
                ),
            },
          ]
        : []),
    ]);
  const timerRunning = lead.timed && !lead.firstReplyAt && lead.status !== "won" && lead.status !== "lost";
  const doSave = (reply?: "call" | "sms") => {
    Keyboard.dismiss();
    void act(async () => {
      if (reply) await rpc("lead.logReply", id, reply);
      await rpc("lead.update", id, { ...(picked !== lead.status ? { status: picked } : {}), ...(note.trim() ? { note } : {}) });
      setNote("");
      setStatus(null);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    });
  };
  // Only a note, while the timer runs: ask whether the customer was reached, so the timer isn't left running by mistake.
  const save = () => {
    if (timerRunning && !data.call && picked === lead.status && note.trim())
      Alert.alert(t("lead.reachedAsk"), t("lead.reachedBody"), [
        { text: t("lead.yesCalled"), onPress: () => doSave("call") },
        { text: t("lead.yesTexted"), onPress: () => doSave("sms") },
        { text: t("lead.justNote"), style: "cancel", onPress: () => doSave() },
      ]);
    else doSave();
  };
  const assigneeName = !lead.assignedTo
    ? t("lead.nobody")
    : lead.assignedTo === me?.user.id
      ? t("common.you")
      : (data.members.find((m) => (m.userId ?? m.id) === lead.assignedTo)?.name ?? t("common.someone"));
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
          headerRight: () => <IconButton icon="more" label={t("common.more")} onPress={more} />,
        }}
      />
      <KeyboardLift iosOffset={100}>
        <ScrollView ref={scroller} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" stickyHeaderIndices={[1]} contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 4, paddingBottom: 20 }}>
          <View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <SiteBadge short={data.source.short} size={44} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: c.text, fontSize: 22, lineHeight: 28, fontWeight: "800" }} numberOfLines={2}>{lead.name || t("leads.customer")}</Text>
              <T size={13} tone="text2" numberOfLines={2}>{data.source.name} · {receivedLabel(lead.receivedAt)}{lead.kind && lead.kind !== "quote" ? ` · ${lead.kind.replace("_", " ")}` : ""}</T>
            </View>
          </View>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 12, marginBottom: 4, flexWrap: "wrap" }}>
            {lead.timed ? <LeadTimerPill dueAt={lead.replyDueAt} repliedAt={lead.firstReplyAt} receivedAt={lead.receivedAt} /> : null}
            {st ? <Pill label={t(st[1])} tone={st[2]} /> : <Pill label={lead.status} />}
            {lead.followUpAt ? <Pill icon="clock" label={t("lead.followUpAt", { when: fmt(lead.followUpAt) })} /> : null}
          </View>
          {data.call ? (
            <LeadCallPanel call={data.call} phone={lead.phone} canEdit={data.canEdit} busy={busy} onStart={(incoming) => void act(() => rpc("lead.callStart", id, incoming))} onAnswer={(a) => void act(() => rpc("lead.callAnswer", id, a))} onDial={() => lead.phone && void callNumber(lead.phone, afterCall)} />
          ) : null}
          {data.canEdit && timerRunning && !data.call ? (
            <View style={{ marginTop: 10, gap: 8 }}>
              <T size={13} tone="text2">{t("lead.replyQuick")}</T>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Btn label={t("lead.iCalled")} icon="call" flex={1} busy={busy} onPress={() => void act(() => rpc("lead.logReply", id, "call"), t("lead.loggedStopped"))} />
                <Btn label={t("lead.iTexted")} icon="chat" flex={1} busy={busy} onPress={() => void act(() => rpc("lead.logReply", id, "sms"), t("lead.loggedStopped"))} />
              </View>
            </View>
          ) : null}
          </View>
          {/* Stays at the top while scrolling, so the other tabs are always one tap away */}
          <View style={{ backgroundColor: c.surface, paddingTop: 10, paddingBottom: 6 }}>
            <Segment<Tab> value={shownTab} label={t("lead.tabs.label")} onChange={(k) => { Keyboard.dismiss(); setTab(k); if (k !== "texts") scroller.current?.scrollTo({ y: 0, animated: false }); }}
              options={[...(data.texts ? [["texts", `${t("lead.tabs.texts")}${data.texts.handOff ? " •" : ""}`] as [Tab, string]] : []), ["details", t("lead.tabs.details")], ["history", t("lead.history")]]} />
            {shownTab === "texts" && data.texts?.handOff ? <LeadTextsNeed why={data.texts.handOff} /> : null}
          </View>
          {shownTab === "texts" && data.texts ? <LeadTextsList chat={chat} texts={data.texts} canEdit={data.canEdit} fmt={fmt} /> : null}
          {shownTab === "details" ? (
          <View>
          <KeyValue label={t("lead.assigned")} width={96}>{assigneeName}</KeyValue>
          {lead.partType ? <KeyValue label={t("lead.part")} width={96}>{lead.partType}</KeyValue> : null}
          {lead.vehicle ? <KeyValue label={t("lead.vehicle")} width={96}>{lead.vehicle}</KeyValue> : null}
          {lead.productUrl ? (
            <KeyValue label={t("lead.product")} width={96}>
              <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(lead.productUrl!)}>
                <T size={14} weight="600" tone="brandText" numberOfLines={2}>{lead.productUrl.replace(/^https?:\/\//, "")}</T>
              </Pressable>
            </KeyValue>
          ) : null}
          {location ? <KeyValue label={t("lead.location")} width={96}>{location}</KeyValue> : null}
          {data.call?.hidden ? <KeyValue label={t("lead.phone")} width={96}>{t(data.canEdit ? "lead.tap.hidden" : "lead.tap.hiddenOther")}</KeyValue> : null}
          {lead.phone ? (
            <KeyValue label={t("lead.phone")} width={96}>
              <Pressable accessibilityRole="link" onPress={() => data.canEdit && void callNumber(lead.phone!, afterCall)}><T size={14} weight="600" tone="brandText">{lead.phone}</T></Pressable>
            </KeyValue>
          ) : null}
          {lead.email ? (
            <KeyValue label={t("lead.email")} width={96}>
              <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(`mailto:${lead.email}`)}><T size={14} weight="600" tone="brandText" numberOfLines={1}>{lead.email}</T></Pressable>
            </KeyValue>
          ) : null}
          {lead.message ? <KeyValue label={t("lead.note")} width={96} last>{`“${lead.message}”`}</KeyValue> : null}

          {data.canEdit ? (
            <>
              <T size={15} weight="700" style={{ marginTop: 18, marginBottom: 10 }}>{t("lead.updateResponse")}</T>
              <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {STATUSES.map(([k, l]) => <Chip key={k} label={t(l)} on={picked === k} onPress={() => setStatus(k)} />)}
              </View>
              <TextInput accessibilityLabel={t("lead.note")} placeholder={t("lead.notePh")} placeholderTextColor={c.muted} value={note} onChangeText={setNote} multiline
                style={{ marginTop: 12, minHeight: 80, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 10, borderRadius: 12, borderWidth: 1, borderColor: c.border2, backgroundColor: c.surface, color: c.text, fontSize: 15, lineHeight: 21, textAlignVertical: "top", letterSpacing: 0 }} />
            </>
          ) : (
            <T tone="text2" style={{ marginTop: 16 }}>{t("lead.onlyAssigned")}</T>
          )}
          {saved ? <T tone="success" weight="600" accessibilityLiveRegion="polite" style={{ marginTop: 8 }}>✓ {t("lead.saved")}</T> : null}

          </View>
          ) : null}
          {shownTab === "history" ? (
          <View style={{ paddingTop: 10, gap: 6 }}>
          {hideImpliedReplies(data.events).slice().reverse().map((e) => (
            <View key={e.id} style={{ borderLeftWidth: 2, borderColor: c.border2, paddingLeft: 12, paddingVertical: 4, gap: 2 }}>
              <T size={14} weight="600">{eventLabel(e.type)}{e.type === "note" && e.data?.text ? `: ${String(e.data.text)}` : ""}</T>
              <T tone="muted" size={12}>{fmt(e.at)}{e.actorName || e.actor ? ` · ${e.actorName ?? e.actor}` : ""}</T>
            </View>
          ))}
          </View>
          ) : null}
        </ScrollView>
        {data.canEdit && shownTab === "texts" ? <LeadTextBox chat={chat} /> : null}
        {data.canEdit && shownTab !== "texts" && (
          <BottomBar>
            {lead.phone && !data.call ? <Btn label={t("lead.call")} icon="call" height={48} size={15} flex={1} onPress={() => void callNumber(lead.phone!, afterCall)} /> : null}
            <Btn label={t("lead.saveUpdate")} kind="p"
 icon="check" height={48} size={15} flex={1.6} busy={busy} disabled={!changed} onPress={save} />
          </BottomBar>
        )}
      </KeyboardLift>
    </Screen>
  );
}
