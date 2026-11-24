import type { ChatMessagePayload } from "@connect/shared";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { Alert } from "react-native";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";
import { plainBody } from "./message";

const QUICK = ["👍", "❤️", "😂", "🎉", "👀", "✅"];

/** Long-press menu (design MLongPress): react, reply in thread, copy, pin, create task, edit, delete. */
export function messageMenu(m: ChatMessagePayload, o: { me?: string; isAdmin: boolean; name: (id: string) => string; inThread?: boolean; onEdit: (m: ChatMessagePayload) => void }) {
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  const fail = (e: unknown) => Alert.alert("Couldn't do that", e instanceof Error ? e.message : "Try again");
  const mine = m.authorId === o.me;
  showSheet(undefined, [
    { label: "React…", onPress: () => showSheet("React", QUICK.map((e) => ({ label: e, onPress: () => void rpc("chat.react", m.id, e).catch(fail) })), { row: true }) },
    ...(!o.inThread && !m.threadRootId ? [{ label: "Reply in thread", onPress: () => router.push(`/thread/${m.id}`) }] : []),
    { label: "Copy text", onPress: () => void Clipboard.setStringAsync(plainBody(m.body, o.name)) },
    { label: m.pinned ? "Unpin" : "Pin to conversation", onPress: () => void rpc("chat.pin", m.id, !m.pinned).catch(fail) },
    {
      label: "Create task",
      onPress: () =>
        void rpc<{ key: string }>("task.create", { title: plainBody(m.body, o.name).replace(/\s+/g, " ").slice(0, 120) || "Task from chat", description: plainBody(m.body, o.name), assigneeIds: m.authorId ? [m.authorId] : [], fromMessageId: m.id, postCard: true })
          .then((t) => t?.key && router.push(`/task/${t.key}`))
          .catch(fail),
    },
    ...(mine && m.kind === "text" ? [{ label: "Edit", onPress: () => o.onEdit(m) }] : []),
    ...(mine || o.isAdmin ? [{ label: "Delete", destructive: true, onPress: () => Alert.alert("Delete this message for everyone?", undefined, [{ text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: () => void rpc("chat.delete", m.id).catch(fail) }]) }] : []),
  ]);
}
