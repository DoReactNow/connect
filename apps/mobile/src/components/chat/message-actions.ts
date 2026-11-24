import type { ChatMessagePayload } from "@connect/shared";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { Alert } from "react-native";
import { rpc } from "@/lib/rpc";
import { EMOJI, showSheet, type SheetItem } from "@/lib/sheet";
import { plainBody, timeOf } from "./message";

const QUICK = ["👍", "❤️", "😂", "🎉", "👀", "🙏"];

/**
 * Long-press menu (design MLongPress): emoji row, message preview, then Reply in thread, Create task, Copy text,
 * Pin to channel, Edit, Delete. ("Remind me" is on the board but Connect has no message reminders yet.)
 */
export function messageMenu(m: ChatMessagePayload, o: { me?: string; isAdmin: boolean; name: (id: string) => string; inThread?: boolean; channel?: boolean; onEdit: (m: ChatMessagePayload) => void; threadChannel?: string }) {
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  const fail = (e: unknown) => Alert.alert("Couldn't do that", e instanceof Error ? e.message : "Try again");
  const mine = m.authorId === o.me;
  const react = (e: string) => void rpc("chat.react", m.id, e).catch(fail);
  const text = plainBody(m.body, o.name);
  const items: SheetItem[] = [
    ...(!o.inThread && !m.threadRootId ? [{ label: "Reply in thread", icon: "reply" as const, onPress: () => router.push({ pathname: "/thread/[id]", params: { id: m.id, ...(o.threadChannel ? { channel: o.threadChannel } : {}) } }) }] : []),
    {
      label: "Create task",
      icon: "newtask",
      onPress: () =>
        void rpc<{ key: string }>("task.create", { title: text.replace(/\s+/g, " ").slice(0, 120) || "Task from chat", description: text, assigneeIds: m.authorId ? [m.authorId] : [], fromMessageId: m.id, postCard: true })
          .then((t) => t?.key && router.push(`/task/${t.key}`))
          .catch(fail),
    },
    ...(text ? [{ label: "Copy text", icon: "copy" as const, onPress: () => void Clipboard.setStringAsync(text) }] : []),
    { label: m.pinned ? "Unpin" : o.channel === false ? "Pin to conversation" : "Pin to channel", icon: "pin", onPress: () => void rpc("chat.pin", m.id, !m.pinned).catch(fail) },
    ...(mine && m.kind === "text" ? [{ label: "Edit", icon: "edit" as const, onPress: () => o.onEdit(m) }] : []),
    ...(mine || o.isAdmin ? [{ label: "Delete", icon: "x" as const, destructive: true, onPress: () => Alert.alert("Delete this message for everyone?", undefined, [{ text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: () => void rpc("chat.delete", m.id).catch(fail) }]) }] : []),
  ];
  showSheet(undefined, items, {
    reactions: { emojis: QUICK, onPick: react, onMore: () => showSheet("React", [], { emojiGrid: { emojis: EMOJI, onPick: react } }) },
    preview: { author: mine ? "You" : m.authorId ? o.name(m.authorId) : "Bot", time: timeOf(m.createdAt), text: text || (m.attachments.length ? `📎 ${m.attachments.map((a) => a.name).join(", ")}` : "") },
  });
}
