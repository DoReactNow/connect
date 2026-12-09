import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, Text, TextInput, View, type TextInputInstance } from "react-native";
import { Avatar, IconButton } from "@/components/kit";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useIosKeyboardShown } from "@/components/keyboard-lift";
import { Icon } from "@/components/icon";
import { useTheme } from "@/hooks/use-theme";
import { useCan, useMe, usePeople } from "@/lib/me";
import { showSheet } from "@/lib/sheet";
import { pickEmoji } from "@/lib/emoji-pick";
import { pickAndUpload, type Uploaded } from "@/lib/upload";
import { getDraft, getTeams, saveDraft, draftTarget } from "@/lib/chat-extras";
import { RealtimeEvent } from "@connect/shared";
import { useRealtime } from "@/lib/realtime";
import { rpc } from "@/lib/rpc";
import { useT } from "@/lib/i18n";
import { go, openNewPoll, pickGif, pickScheduleTime, SCHEDULE_PRESETS, useChatExtras, type ScheduledItem } from "./round2";

/** "@Ravi Kumar" typed or picked → the <@id> token the server reads as a mention (longest names first). */
export function toMentions(text: string, people: { id: string; name: string }[]) {
  let out = text;
  for (const p of [...people].sort((a, b) => b.name.length - a.name.length)) {
    if (!p.name) continue;
    const esc = p.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`(^|\\s)@${esc}(?=$|[\\s.,!?:;])`, "g"), `$1<@${p.id}>`);
  }
  return out;
}
/** "@Night sales" picked from the Mention sheet → <!team:id|Night sales> (an @group: the team's members get notified). */
export function toTeamMentions(text: string, teams: { id: string; name: string }[]) {
  let out = text;
  for (const tm of [...teams].sort((a, b) => b.name.length - a.name.length)) {
    const esc = tm.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`(^|\\s)@${esc}(?=$|[\\s.,!?:;])`, "g"), `$1<!team:${tm.id}|${tm.name}>`);
  }
  return out;
}
/** The reverse, for editing a message: <@id> → "@Name", <!team:id|Name> → "@Name". */
export const fromMentions = (text: string, name: (id: string) => string) =>
  text.replace(/<!team:[0-9a-f-]{36}\|([^>\n]{1,80})>/g, "@$1").replace(/<@([A-Za-z0-9_-]+)>/g, (_, id: string) => `@${name(id)}`);

/** Formatting bar (website: bold, italic, strike, link, list, code): icon + label key. */
const FORMATS = [["bold", "composer.bold"], ["italic", "composer.italic"], ["strike", "composer.strike"], ["link", "composer.addLink"], ["list", "composer.bullets"], ["code", "composer.code"]] as const;

/**
 * Message box (design p6.py → mcomposer): round attach button, rounded field with an Emoji button, round Send button.
 * Attach opens the 5-tile sheet (design MAttach): Camera, Photos, File, Task, Mention. Files ≤ 2 MB.
 */
export function Composer({ conversationId, threadRootId = null, placeholder, onSend, editing, onCancelEdit, onTyping, allowTask = true, top, quote, onCancelQuote }: {
  conversationId: string; threadRootId?: string | null; placeholder: string; onSend: (body: string, attachmentIds: string[]) => Promise<void>; editing?: { body: string } | null; onCancelEdit?: () => void; onTyping?: () => void; allowTask?: boolean; top?: React.ReactNode;
  /** Quote reply: "Replying to Ravi" bar with the quoted line; the screen sends its id with the message */
  quote?: { author: string; text: string } | null; onCancelQuote?: () => void;
}) {
  const c = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const kbShown = useIosKeyboardShown(); // iPhone keyboard up: no home-indicator padding under the box
  const people = usePeople();
  const { me } = useMe();
  const can = useCan(); // Settings → Roles: "Use tasks" (2026-12-09)
  const taskOk = allowTask && can("use_tasks");
  // Editing a message, or my unsent draft for this box (saved to the account: same on the website and desktop)
  const [text, setText] = useState(() => (editing ? fromMentions(editing.body, people.name) : fromMentions(getDraft(draftTarget(conversationId, threadRootId)), people.name)));
  // Saved 1.5 s after the last key. A draft still waiting when the screen closes is saved then (QA 2026-12-10: Back
  // right after typing lost it); after a send the draft is cleared at once (Back within 1.5 s brought it back).
  const pendingDraft = useRef<string | null>(null);
  useEffect(() => {
    if (editing) return;
    const body = text.trim() ? toTeamMentions(toMentions(text.trim(), people.list), getTeams()) : "";
    pendingDraft.current = body;
    const timer = setTimeout(() => {
      pendingDraft.current = null;
      saveDraft(conversationId, threadRootId, body);
    }, 1500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, editing, conversationId, threadRootId]);
  useEffect(
    () => () => {
      if (pendingDraft.current !== null) saveDraft(conversationId, threadRootId, pendingDraft.current);
      pendingDraft.current = null;
    },
    [conversationId, threadRootId],
  );
  const [files, setFiles] = useState<Uploaded[]>([]);
  const [busy, setBusy] = useState(false);
  const { features } = useChatExtras();
  // Scheduled messages waiting in this box ("2 scheduled here · See all")
  const [scheduledN, setScheduledN] = useState(0);
  const countScheduled = () =>
    void rpc<ScheduledItem[]>("chat.scheduled", conversationId)
      .then((l) => setScheduledN(l.filter((x) => x.status === "pending" && (x.threadRootId ?? null) === (threadRootId ?? null)).length))
      .catch(() => {});
  useEffect(countScheduled, [conversationId, threadRootId]);
  useRealtime<{ scheduled?: boolean }>(RealtimeEvent.ChatConversation, (p) => p?.scheduled && countScheduled());
  const input = useRef<TextInputInstance>(null);
  const attach = (kind: "photo" | "camera" | "file") =>
    void (async () => {
      try {
        setBusy(true);
        const f = await pickAndUpload(kind, conversationId);
        if (f) setFiles((x) => [...x, f]);
      } catch (e) {
        Alert.alert(t("composer.couldntAttach"), e instanceof Error ? e.message : t("common.tryAgain"));
      } finally {
        setBusy(false);
      }
    })();
  // Cursor position: for @mention suggestions and the formatting bar
  // iOS owns the cursor while typing (a controlled cursor jumps); we only move it once after a button inserts text
  const [sel, setSel] = useState<{ start: number; end: number }>({ start: text.length, end: text.length });
  const [focused, setFocused] = useState(false);
  // Tapping a format button can take focus from the box for a moment: keep the bar (and the tap) alive meanwhile
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onFocusBox = () => {
    if (blurTimer.current) clearTimeout(blurTimer.current);
    setFocused(true);
  };
  const onBlurBox = () => {
    if (blurTimer.current) clearTimeout(blurTimer.current);
    blurTimer.current = setTimeout(() => setFocused(false), 250);
  };
  // Never bind the cursor with a "selection" prop: switching it on/off made iOS drop keystrokes (the box showed
  // "**asap**" but "**a**" was sent). Move it once with the input's own setSelection after the new text is in.
  const moveCursor = (start: number, end = start) => {
    setSel({ start, end });
    setTimeout(() => input.current?.setSelection?.(start, end), 40);
  };
  const caret = Math.min(sel.start, text.length);
  const mentionMatch = focused ? text.slice(0, caret).match(/(^|\s)@([\p{L}\p{N}._-]{0,30})$/u) : null;
  const mq = mentionMatch ? mentionMatch[2]!.toLowerCase() : null;
  // Suggestions while typing "@ra…" (website has the same list): people, then teams, then @channel / @here
  const candidates: { key: string; label: string; userId?: string; hint?: string }[] =
    mq === null
      ? []
      : [
          ...people.list.filter((p) => p.id !== me?.user.id && p.name.toLowerCase().includes(mq)).slice(0, 6).map((p) => ({ key: p.id, label: p.name, userId: p.id })),
          ...getTeams().filter((tm) => tm.name.toLowerCase().includes(mq)).slice(0, 3).map((tm) => ({ key: `team:${tm.id}`, label: tm.name, hint: t("common.people", { count: tm.members }) })),
          ...["channel", "here"].filter((k) => k.startsWith(mq)).map((k) => ({ key: `@${k}`, label: k, hint: t(k === "here" ? "composer.hereHint" : "composer.channelHint") })),
        ];
  const choose = (label: string) => {
    if (!mentionMatch) return;
    const start = caret - mentionMatch[2]!.length - 1;
    const add = `@${label} `;
    const next = text.slice(0, start) + add + text.slice(caret);
    setText(next);
    moveCursor(start + add.length);
  };
  // Formatting bar (website: bold, italic, strike, link, list, code) — markdown the message renderer understands
  const wrapSel = (before: string, after = before) => {
    const a = Math.min(sel.start, text.length), b = Math.min(sel.end, text.length);
    setText(text.slice(0, a) + before + text.slice(a, b) + after + text.slice(b));
    moveCursor(a + before.length, b + before.length);
    input.current?.focus();
  };
  const bullets = () => {
    const a = Math.min(sel.start, text.length), b = Math.min(sel.end, text.length);
    const start = text.lastIndexOf("\n", a - 1) + 1;
    const lines = text.slice(start, b).split("\n");
    const allOn = lines.every((l) => l.startsWith("• "));
    const block = lines.map((l) => (allOn ? l.slice(2) : l.startsWith("• ") ? l : `• ${l}`)).join("\n");
    setText(text.slice(0, start) + block + text.slice(b));
    moveCursor(start + block.length);
  };
  const code = () => (text.slice(sel.start, sel.end).includes("\n") ? wrapSel("```\n", "\n```") : wrapSel("`"));
  const addLink = () => {
    const a = Math.min(sel.start, text.length), b = Math.min(sel.end, text.length);
    const put = (raw: string | undefined) => {
      const v = raw?.trim();
      if (!v) return;
      const url = /^https?:\/\//i.test(v) ? v : `https://${v}`;
      const chosen = text.slice(a, b);
      const add = chosen ? `${chosen} (${url})` : `${a && !/\s$/.test(text.slice(0, a)) ? " " : ""}${url} `;
      setText(text.slice(0, a) + add + text.slice(b));
      moveCursor(a + add.length);
    };
    if (Platform.OS === "ios" && Alert.prompt) Alert.prompt(t("composer.addLink"), t("composer.linkAddress"), put, "plain-text", "", "url");
    else wrapSel("https://", "");
  };
  /** A formatting-bar button: keep the box focused, then apply it. */
  const format = (kind: (typeof FORMATS)[number][0]) => {
    onFocusBox();
    input.current?.focus();
    if (kind === "bold") wrapSel("**");
    else if (kind === "italic") wrapSel("_");
    else if (kind === "strike") wrapSel("~");
    else if (kind === "link") addLink();
    else if (kind === "list") bullets();
    else code();
  };
  const insert = (s: string) => {
    setText((x) => (x && !/\s$/.test(x) ? `${x} ${s}` : `${x}${s}`));
    setTimeout(() => input.current?.focus(), 80);
  };
  const mention = () =>
    showSheet(t("composer.mentionSomeone"), [
      // @groups first (Teams): everyone in the team who's in this chat gets notified
      ...getTeams().map((tm) => ({ label: tm.name, icon: "users" as const, hint: t("composer.teamHint", { people: t("common.people", { count: tm.members }) }), onPress: () => insert(`@${tm.name} `) })),
      ...people.list.map((p) => ({ label: p.name, icon: "at" as const, onPress: () => insert(`@${p.name} `) })),
    ]);
  const openAttach = () =>
    showSheet(undefined, [], {
      tiles: [
        { label: t("composer.camera"), icon: "camera", tone: "success", onPress: () => attach("camera") },
        { label: t("composer.photos"), icon: "image", tone: "brand", onPress: () => attach("photo") },
        { label: t("composer.file"), icon: "file", tone: "info", onPress: () => attach("file") },
        ...(!threadRootId ? [{ label: t("composer.poll"), icon: "list" as const, tone: "success" as const, onPress: () => openNewPoll(conversationId) }] : []),
        ...(features.gifs ? [{ label: t("composer.gif"), icon: "image" as const, tone: "brand" as const, onPress: () => pickGif((url) => void onSend(url, []).catch((e: unknown) => Alert.alert(t("composer.gifNotSent"), e instanceof Error ? e.message : t("common.tryAgain")))) }] : []),
        ...(taskOk ? [{ label: t("composer.task"), icon: "newtask" as const, tone: "warning" as const, onPress: () => router.push({ pathname: "/new-task", params: { conversationId } }) }] : []),
        { label: t("composer.mention"), icon: "at", tone: "danger", onPress: mention },
      ],
    });
  const send = async () => {
    const body = toTeamMentions(toMentions(text.trim(), people.list), getTeams());
    if (!body && !files.length) return;
    setBusy(true);
    try {
      await onSend(body, files.map((f) => f.id));
      setText("");
      setFiles([]);
      if (!editing) {
        pendingDraft.current = null;
        saveDraft(conversationId, threadRootId, ""); // sent: no draft left behind, even if Back is tapped right away
      }
    } catch (e) {
      Alert.alert(t("composer.notSent"), e instanceof Error ? e.message : t("common.tryAgain"));
    } finally {
      setBusy(false);
    }
  };
  const canSend = !!text.trim() || files.length > 0;
  /** Long-press Send → Schedule (text only, up to 30 days, times in my own time zone). */
  const schedule = () => {
    if (editing) return;
    if (files.length) return Alert.alert(t("composer.textOnly"), t("composer.textOnlyBody"));
    const body = toTeamMentions(toMentions(text.trim(), people.list), getTeams());
    if (!body) return Alert.alert(t("composer.writeFirst"), t("composer.writeFirstBody"));
    if (/^\/task\s/i.test(body)) return Alert.alert(t("composer.noCommands"));
    const at = (when: string) =>
      void rpc<{ label: string }>("chat.schedule", { conversationId, body, when, threadRootId })
        .then((r) => {
          setText("");
          saveDraft(conversationId, threadRootId, "");
          countScheduled();
          Alert.alert(t("composer.scheduled"), t("composer.scheduledBody", { when: /^\d/.test(r.label) ? t("composer.atTime", { label: r.label }) : r.label }));
        })
        .catch((e: unknown) => Alert.alert(t("composer.notScheduled"), e instanceof Error ? e.message : t("common.tryAgain")));
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    showSheet(
      t("composer.scheduleMessage"),
      [
        ...SCHEDULE_PRESETS.map(([k, l]) => ({ label: t(l), icon: "clock" as const, onPress: () => at(k) })),
        { label: t("composer.customTime"), icon: "calendar" as const, onPress: () => pickScheduleTime((w) => at(w)) },
      ],
      { subtitle: t("composer.scheduleSubtitle") },
    );
  };
  return (
    <View style={{ borderTopWidth: top ? 0 : 1, borderColor: c.border, backgroundColor: c.surface, paddingBottom: kbShown ? 8 : Math.max(insets.bottom, 8) }}>
      {top}
      {scheduledN > 0 && !editing ? (
        <Pressable accessibilityRole="button" onPress={() => go("/scheduled")} style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16, paddingTop: 8 }}>
          <Icon name="clock" size={13} color={c.brandText} />
          <Text style={{ color: c.text2, fontSize: 12, flexShrink: 1 }} numberOfLines={1}>{t("composer.scheduledHere", { count: scheduledN })}<Text style={{ color: c.brandText, fontWeight: "700" }}>{t("common.seeAll")}</Text></Text>
        </Pressable>
      ) : null}
      {quote && !editing && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginHorizontal: 12, marginTop: 8, paddingVertical: 6, paddingLeft: 8, paddingRight: 6, borderRadius: 8, backgroundColor: c.well }}>
          <View style={{ width: 3, alignSelf: "stretch", borderRadius: 2, backgroundColor: c.brand }} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ color: c.text, fontSize: 12, fontWeight: "700" }} numberOfLines={1}>{t("composer.replyingTo", { name: quote.author })}</Text>
            <Text style={{ color: c.text2, fontSize: 12 }} numberOfLines={1}>{quote.text}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={t("composer.removeQuote")} onPress={onCancelQuote} hitSlop={8} style={{ padding: 4 }}>
            <Icon name="x" size={16} color={c.text2} />
          </Pressable>
        </View>
      )}
      {editing && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingTop: 8 }}>
          <Icon name="edit" size={14} color={c.brandText} />
          <Text style={{ flex: 1, color: c.brandText, fontSize: 13, fontWeight: "600" }}>{t("composer.editingMessage")}</Text>
          <Pressable onPress={onCancelEdit} hitSlop={8}><Text style={{ color: c.text2, fontSize: 13 }}>{t("common.cancel")}</Text></Pressable>
        </View>
      )}
      {files.length > 0 && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, paddingHorizontal: 12, paddingTop: 8 }}>
          {files.map((f) => (
            <Pressable key={f.id} accessibilityRole="button" accessibilityLabel={t("composer.removeFile", { name: f.name })} onPress={() => setFiles((x) => x.filter((y) => y.id !== f.id))} style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, height: 30, borderRadius: 15, backgroundColor: c.well, borderWidth: 1, borderColor: c.border }}>
              <Icon name={f.mime.startsWith("image/") ? "image" : "file"} size={14} color={c.text2} />
              <Text style={{ color: c.text, fontSize: 12, maxWidth: 160 }} numberOfLines={1}>{f.name}</Text>
              <Icon name="x" size={13} color={c.muted} />
            </Pressable>
          ))}
        </View>
      )}
      {candidates.length > 0 ? (
        <ScrollView keyboardShouldPersistTaps="always" style={{ maxHeight: 200, marginHorizontal: 10, marginTop: 8, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.raised }}>
          {candidates.map((m) => (
            <Pressable key={m.key} accessibilityRole="button" accessibilityLabel={`@${m.label}`} onPress={() => { onFocusBox(); input.current?.focus(); choose(m.label); }} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: pressed ? c.hover : "transparent" })}>
              {m.userId ? <Avatar id={m.userId} name={m.label} size={28} /> : <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c.tint, alignItems: "center", justifyContent: "center" }}><Icon name={m.key.startsWith("team:") ? "users" : "at"} size={15} color={c.brandText} /></View>}
              <Text style={{ flex: 1, color: c.text, fontSize: 15, fontWeight: "600" }} numberOfLines={1}>{m.label}</Text>
              {m.hint ? <Text style={{ color: c.muted, fontSize: 12 }} numberOfLines={1}>{m.hint}</Text> : null}
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      {focused && candidates.length === 0 ? (
        <View accessibilityRole="toolbar" style={{ flexDirection: "row", alignItems: "center", gap: 2, paddingHorizontal: 12, paddingTop: 6 }}>
          {FORMATS.map(([icon, label]) => (
            <IconButton key={icon} icon={icon} label={t(label)} size={32} onPress={() => format(icon)} />
          ))}
        </View>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, paddingHorizontal: 10, paddingTop: 8 }}>
        {!editing && <IconButton icon="plus" label={t("composer.addAttachment")} round filled="hover" onPress={openAttach} />}
        <View style={{ flex: 1, flexDirection: "row", alignItems: "flex-end", minHeight: 40, paddingLeft: 14, paddingRight: 4, borderRadius: 20, backgroundColor: c.well, borderWidth: 1, borderColor: c.border2 }}>
          <TextInput
            ref={input}
            autoFocus={!!editing} // Edit: ready to type straight away
            accessibilityLabel={placeholder}
            value={text}
            onChangeText={(v) => {
              setText(v);
              if (v) onTyping?.();
            }}
            onSelectionChange={(e) => setSel(e.nativeEvent.selection)}
            onFocus={onFocusBox}
            onBlur={onBlurBox}
            placeholder={placeholder}
            placeholderTextColor={c.muted}
            multiline
            style={{ flex: 1, minHeight: 38, maxHeight: 140, paddingTop: 9, paddingBottom: 9, color: c.text, fontSize: 15, letterSpacing: 0 }}
          />
          <IconButton icon="smile" label={t("composer.emoji")} size={32} onPress={() => pickEmoji(t("composer.emoji"), (e) => insert(e), { custom: true })} />
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={editing ? t("common.save") : t("common.send")} accessibilityHint={editing ? undefined : t("composer.sendHint")}
 onPress={() => void send()} onLongPress={schedule} delayLongPress={400} disabled={busy || !canSend}
          style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, backgroundColor: pressed ? c.brandHover : c.brand, alignItems: "center", justifyContent: "center", opacity: canSend || busy ? 1 : 0.5 })}>
          {busy ? <ActivityIndicator color={c.onBrand} /> : <Icon name={editing ? "check" : "send"} size={18} color={c.onBrand} strokeWidth={2} />}
        </Pressable>
      </View>
    </View>
  );
}
