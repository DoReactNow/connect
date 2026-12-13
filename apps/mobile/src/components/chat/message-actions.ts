import { GIPHY_MEDIA_RE, type ChatMessagePayload } from "@connect/shared";
import { getProfileTz, localToIso } from "@/lib/dates";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { Alert } from "react-native";
import { isSaved, toggleSaved } from "@/lib/chat-extras";
import { rpc } from "@/lib/rpc";
import { showSheet, type SheetItem } from "@/lib/sheet";
import { pickEmoji } from "@/lib/emoji-pick";
import { t } from "@/lib/i18n/core";
import { API_URL } from "@/lib/config";
import { canQuoteMobileMessage, messageLinkUrl, mobileQuotePreview } from "@/lib/message-menu-helper";
import { timeOf } from "./message";
import { getExtras, go, pickScheduleTime, translateMessage } from "./round2";
import { reportMenu } from "@/lib/report";
import { blockMenu } from "@/lib/block";

const QUICK = ["👍", "❤️", "😂", "🎉", "👀", "🙏"];
const GIF = GIPHY_MEDIA_RE;
const REMIND = [["20m", "messageMenu.remind20m"], ["1h", "messageMenu.remind1h"], ["3h", "messageMenu.remind3h"], ["tomorrow", "messageMenu.remindTomorrow"]] as const;
type Reminder = { id: string; label: string };

/** "Remind me" → the choices (and Cancel when one is already set). Only I get the reminder, as a notification. */
async function remindMenu(messageId: string, fail: (e: unknown) => void) {
  const mine = await rpc<Reminder[]>("chat.reminders", messageId).catch(() => null);
  const current = mine?.[0] ?? null;
  const set = (when: string) =>
    void rpc<Reminder>("chat.remind", messageId, when)
      .then((r) => Alert.alert(t("messageMenu.reminderSet"), t("messageMenu.reminderSetFor", { label: r.label })))
      .catch(fail);
  const items: SheetItem[] = REMIND.map(([k, l]) => ({ label: t(l), icon: "clock" as const, onPress: () => set(k) }));
  // Any date and time (website has it too)
  items.push({ label: t("time.pickDateTime"), icon: "calendar", onPress: () => pickScheduleTime((w) => set(localToIso(w, getProfileTz())), t("messageMenu.remindMe"), { action: t("messageMenu.remindMe") }) });
  if (current)
    items.push({
      label: t("messageMenu.cancelReminder"),
      hint: t("messageMenu.setFor", { label: current.label }),
      icon: "x",
      destructive: true,
      onPress: () => void rpc("chat.cancelReminder", current.id).then(() => Alert.alert(t("messageMenu.reminderCancelled"))).catch(fail),
    });
  showSheet(current ? t("messageMenu.remindMeSet", { label: current.label }) : t("messageMenu.remindMe"), items);
}

/**
 * Long-press menu (design MLongPress): emoji row, message preview, then Reply in thread, Quote reply, Create task, Forward,
 * Save for later, Mark as unread, Copy text,
 * Pin to channel, Remind me, Edit, Delete.
 */
export function messageMenu(m: ChatMessagePayload, o: { me?: string; isAdmin: boolean; name: (id: string) => string; inThread?: boolean; channel?: boolean; onEdit: (m: ChatMessagePayload) => void; threadChannel?: string; onQuote?: (m: ChatMessagePayload) => void; onMarkedUnread?: () => void; onBlocked?: () => unknown }) {
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  const fail = (e: unknown) => Alert.alert(t("common.couldntDoThat"), e instanceof Error ? e.message : t("common.tryAgain"));
  const mine = m.authorId === o.me;
  const react = (e: string) => void rpc("chat.react", m.id, e).catch(fail);
  const text = mobileQuotePreview(m, o.name);
  const items: SheetItem[] = [
    ...(o.onQuote && canQuoteMobileMessage(m) ? [{ label: t("messageMenu.quoteReply"), icon: "reply" as const, onPress: () => o.onQuote!(m) }] : []),
    ...(!o.inThread && !m.threadRootId ? [{ label: t("messageMenu.replyInThread"), icon: "thread" as const, onPress: () => router.push({ pathname: "/thread/[id]", params: { id: m.id, ...(o.threadChannel ? { channel: o.threadChannel } : {}) } }) }] : []),
    {
      label: t("messageMenu.createTask"),
      icon: "newtask",
      // Opens the New task sheet filled in (title from the message, assigned to its author) so it can be changed first
      onPress: () => {
        const who = m.authorId ? o.name(m.authorId) : "";
        const mention = who ? ` @${who.split(/\s+/).length <= 2 ? who : who.split(/\s+/)[0]}` : "";
        const title = text.replace(/\s+/g, " ").slice(0, 120) || t("messageMenu.taskFromChat");
        router.push({ pathname: "/new-task", params: { fromMessageId: m.id, prefill: `${title}${mention} `, desc: text.slice(0, 4000) } });
      },
    },
    { label: t("messageMenu.forward"), icon: "send", onPress: () => router.push({ pathname: "/forward", params: { id: m.id } }) },
    {
      label: isSaved(m.id) ? t("messageMenu.removeSaved") : t("messageMenu.saveForLater"),
      icon: "star",
      onPress: () => void toggleSaved(m.id).then((on) => on && Alert.alert(t("messageMenu.savedForLater"), t("messageMenu.savedBody"))).catch(fail),
    },
    ...(!mine ? [{ label: t("messageMenu.markUnread"), icon: "circle" as const, onPress: () => void rpc("chat.markUnread", m.id).then(() => o.onMarkedUnread?.()).catch(fail) }] : []),
    { label: t("messageMenu.copyLink"), icon: "link" as const, onPress: () => void Clipboard.setStringAsync(messageLinkUrl(API_URL, m.conversationId, m.id)).then(() => Alert.alert(t("messageMenu.linkCopied")), () => Alert.alert(t("messageMenu.couldntCopyLink"))) },
    ...(m.kind === "text" && m.body ? [{ label: t("messageMenu.copyText"), icon: "copy" as const, onPress: () => void Clipboard.setStringAsync(text) }] : []),
    // Translate (only when the server has the AI key): shown under the message, only to me
    ...(getExtras().features.translate && m.kind === "text" && text && !GIF.test(m.body.trim())
      ? [
          { label: t("messageMenu.translateEn"), icon: "globe" as const, onPress: () => translateMessage(m.id, "en") },
          { label: t("messageMenu.translateHi"), icon: "globe" as const, onPress: () => translateMessage(m.id, "hi") },
        ]
      : []),
    ...(m.editedAt ? [{ label: t("messageMenu.editHistory"), icon: "clock" as const, onPress: () => go("/edit-history", { id: m.id }) }] : []),
    { label: m.pinned ? t("messageMenu.unpin") : o.channel === false ? t("messageMenu.pinConversation") : t("messageMenu.pinChannel"), icon: "pin", onPress: () => void rpc("chat.pin", m.id, !m.pinned).catch(fail) },
    ...(m.kind !== "system" ? [{ label: t("messageMenu.remindMe"), icon: "bell" as const, onPress: () => void remindMenu(m.id, fail) }] : []),
    ...(mine && m.kind === "text" ? [{ label: t("common.edit"), icon: "edit" as const, onPress: () => o.onEdit(m) }] : []),
    // Report (store rules): someone else's message, never a system or bot message
    ...(!mine && m.authorId && m.kind !== "system" ? [{ label: t("report.message"), icon: "flag" as const, destructive: true, onPress: () => reportMenu({ messageId: m.id }) }] : []),
    ...(!mine && m.authorId && m.kind !== "system" && o.onBlocked ? [{ label: t("block.blockName", { name: o.name(m.authorId) }), icon: "slash" as const, destructive: true, onPress: () => blockMenu({ userId: m.authorId!, name: o.name(m.authorId!) }, false, o.onBlocked!) }] : []),
    ...(mine || o.isAdmin ? [{ label: t("common.delete"), icon: "x" as const, destructive: true, onPress: () => Alert.alert(t("messageMenu.deleteConfirm"), undefined, [{ text: t("common.cancel"), style: "cancel" }, { text: t("common.delete"), style: "destructive", onPress: () => void rpc("chat.delete", m.id).catch(fail) }]) }] : []),
  ];
  showSheet(undefined, items, {
    reactions: { emojis: QUICK, onPick: react, onMore: () => pickEmoji(t("messageMenu.react"), react, { custom: true }) },
    preview: { author: mine ? t("common.you") : m.authorId ? o.name(m.authorId) : t("common.bot"), time: timeOf(m.createdAt), text },
  });
}
