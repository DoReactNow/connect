import type { ChatMessagePayload } from "@connect/shared";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { Alert } from "react-native";
import { isSaved, toggleSaved } from "@/lib/chat-extras";
import { rpc } from "@/lib/rpc";
import { EMOJI, showSheet, type SheetItem } from "@/lib/sheet";
import { plainBody, timeOf } from "./message";

const QUICK = ["👍", "❤️", "😂", "🎉", "👀", "🙏"];
const REMIND = [["20m", "In 20 minutes"], ["1h", "In 1 hour"], ["3h", "In 3 hours"], ["tomorrow", "Tomorrow 9:00 AM"]] as const;
type Reminder = { id: string; label: string };

/** "Remind me" → the choices (and Cancel when one is already set). Only I get the reminder, as a notification. */
async function remindMenu(messageId: string, fail: (e: unknown) => void) {
  const mine = await rpc<Reminder[]>("chat.reminders", messageId).catch(() => null);
  const current = mine?.[0] ?? null;
  const set = (when: string) =>
    void rpc<Reminder>("chat.remind", messageId, when)
      .then((r) => Alert.alert("Reminder set", `Reminder set for ${r.label}`))
      .catch(fail);
  const items: SheetItem[] = REMIND.map(([k, l]) => ({ label: l, icon: "clock" as const, onPress: () => set(k) }));
  if (current)
    items.push({
      label: "Cancel reminder",
      hint: `Set for ${current.label}`,
      icon: "x",
      destructive: true,
      onPress: () => void rpc("chat.cancelReminder", current.id).then(() => Alert.alert("Reminder cancelled")).catch(fail),
    });
  showSheet(current ? `Remind me · set for ${current.label}` : "Remind me", items);
}

/**
 * Long-press menu (design MLongPress): emoji row, message preview, then Reply in thread, Quote reply, Create task, Forward,
 * Save for later, Mark as unread, Copy text,
 * Pin to channel, Remind me, Edit, Delete.
 */
export function messageMenu(m: ChatMessagePayload, o: { me?: string; isAdmin: boolean; name: (id: string) => string; inThread?: boolean; channel?: boolean; onEdit: (m: ChatMessagePayload) => void; threadChannel?: string; onQuote?: (m: ChatMessagePayload) => void; onMarkedUnread?: () => void }) {
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  const fail = (e: unknown) => Alert.alert("Couldn't do that", e instanceof Error ? e.message : "Try again");
  const mine = m.authorId === o.me;
  const react = (e: string) => void rpc("chat.react", m.id, e).catch(fail);
  const text = plainBody(m.body, o.name);
  const items: SheetItem[] = [
    ...(!o.inThread && !m.threadRootId ? [{ label: "Reply in thread", icon: "reply" as const, onPress: () => router.push({ pathname: "/thread/[id]", params: { id: m.id, ...(o.threadChannel ? { channel: o.threadChannel } : {}) } }) }] : []),
    ...(o.onQuote && m.kind === "text" && m.body ? [{ label: "Quote reply", icon: "chat" as const, onPress: () => o.onQuote!(m) }] : []),
    {
      label: "Create task",
      icon: "newtask",
      onPress: () =>
        void rpc<{ key: string }>("task.create", { title: text.replace(/\s+/g, " ").slice(0, 120) || "Task from chat", description: text, assigneeIds: m.authorId ? [m.authorId] : [], fromMessageId: m.id, postCard: true })
          .then((t) => t?.key && router.push(`/task/${t.key}`))
          .catch(fail),
    },
    { label: "Forward…", icon: "send", onPress: () => router.push({ pathname: "/forward", params: { id: m.id } }) },
    {
      label: isSaved(m.id) ? "Remove from saved" : "Save for later",
      icon: "star",
      onPress: () => void toggleSaved(m.id).then((on) => on && Alert.alert("Saved for later", "Find it in Chats → ⋯ → Saved messages.")).catch(fail),
    },
    ...(!mine ? [{ label: "Mark as unread", icon: "circle" as const, onPress: () => void rpc("chat.markUnread", m.id).then(() => o.onMarkedUnread?.()).catch(fail) }] : []),
    ...(text ? [{ label: "Copy text", icon: "copy" as const, onPress: () => void Clipboard.setStringAsync(text) }] : []),
    { label: m.pinned ? "Unpin" : o.channel === false ? "Pin to conversation" : "Pin to channel", icon: "pin", onPress: () => void rpc("chat.pin", m.id, !m.pinned).catch(fail) },
    ...(m.kind !== "system" ? [{ label: "Remind me", icon: "bell" as const, onPress: () => void remindMenu(m.id, fail) }] : []),
    ...(mine && m.kind === "text" ? [{ label: "Edit", icon: "edit" as const, onPress: () => o.onEdit(m) }] : []),
    ...(mine || o.isAdmin ? [{ label: "Delete", icon: "x" as const, destructive: true, onPress: () => Alert.alert("Delete this message for everyone?", undefined, [{ text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: () => void rpc("chat.delete", m.id).catch(fail) }]) }] : []),
  ];
  showSheet(undefined, items, {
    reactions: { emojis: QUICK, onPick: react, onMore: () => showSheet("React", [], { emojiGrid: { emojis: EMOJI, onPick: react } }) },
    preview: { author: mine ? "You" : m.authorId ? o.name(m.authorId) : "Bot", time: timeOf(m.createdAt), text: text || (m.attachments.length ? `📎 ${m.attachments.map((a) => a.name).join(", ")}` : "") },
  });
}
