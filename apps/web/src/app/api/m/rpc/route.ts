/**
 * Phone app → the same server actions the website uses (one place for every rule).
 * Only the actions listed here can be called. Each action checks the session, role and visibility itself;
 * apiAuth() first applies the IP rules and returns 401/403 the app understands.
 * Requires a JSON body, so a browser on another site can't call it without a CORS preflight (which we don't allow).
 */
import { apiAuth } from "@/lib/access";
import * as chat from "@/app/(app)/chat/actions";
import * as leads from "@/app/(app)/leads/actions";
import * as tasks from "@/app/(app)/tasks/actions";
import * as org from "@/app/(app)/settings/org-actions";
import * as notif from "@/app/(app)/settings/notification-actions";
import * as home from "@/app/(app)/home-actions";
import * as pins from "@/app/(app)/pin-actions";
import * as account from "@/app/account-actions";

export const dynamic = "force-dynamic";

/** Turn {a: 1, list: [x, y], flag: true} into FormData for the form-based actions. */
function toForm(o: Record<string, unknown>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(o ?? {})) {
    if (Array.isArray(v)) v.forEach((x) => f.append(k, String(x)));
    else if (v === true) f.append(k, "on");
    else if (v !== false && v != null) f.append(k, String(v));
  }
  return f;
}

type Fn = (...args: never[]) => Promise<unknown>;
const ACTIONS: Record<string, Fn | { form: (f: FormData) => Promise<unknown> }> = {
  // chat
  "chat.send": chat.sendMessageAction,
  "chat.edit": chat.editMessageAction,
  "chat.delete": chat.deleteMessageAction,
  "chat.react": chat.reactAction,
  "chat.pin": chat.pinAction,
  "chat.read": chat.markReadAction,
  "chat.openDirect": chat.openDirectAction,
  "chat.mute": chat.muteAction,
  "chat.join": chat.joinChannelAction,
  "chat.leave": chat.leaveAction,
  "chat.createChannel": chat.createChannelAction, // ({ name, kind: "channel" | "private", topic?, memberIds? })
  "me.status": chat.setMyStatusAction,
  "chat.remind": chat.setReminderAction, // (messageId, "20m" | "1h" | "3h" | "tomorrow" | ISO time)
  "chat.cancelReminder": chat.cancelReminderAction,
  "chat.reminders": chat.myRemindersAction,
  "chat.pinConversation": pins.pinConversationAction,
  "chat.save": pins.saveMessageAction, // (messageId, on) Save for later
  "chat.draft": chat.saveDraftAction, // ({ conversationId, threadRootId?, body }) — empty body clears it
  "chat.sectionCreate": chat.createSectionAction, // (name)
  "chat.sectionRename": chat.renameSectionAction, // (id, name)
  "chat.sectionDelete": chat.deleteSectionAction, // (id)
  "chat.sectionMove": chat.moveSectionAction, // (id, -1 | 1)
  "chat.setSection": chat.setConversationSectionAction, // (conversationId, sectionId | null)
  "chat.markUnread": chat.markUnreadAction, // (messageId)
  "chat.forward": chat.forwardMessageAction, // ({ messageId, conversationIds, note? })
  // leads
  "lead.update": leads.updateLeadAction,
  "lead.logReply": leads.logReplyAction,
  "lead.assign": leads.assignLeadAction,
  "lead.availability": leads.setAvailabilityAction,
  // tasks
  "task.quickAdd": tasks.quickAddAction,
  "task.create": tasks.createTaskAction,
  "task.update": tasks.updateTaskAction,
  "task.status": tasks.setStatusAction,
  "task.comment": tasks.commentAction,
  "task.checklist": tasks.checklistAction,
  "task.watch": tasks.watchAction,
  "task.delete": tasks.deleteTaskAction,
  // home + activity
  "home.snooze": home.snoozeAction,
  "activity.read": home.markNotificationsRead,
  // personal settings (form-based on the web)
  "me.personal": { form: org.savePersonal },
  "me.theme": org.saveTheme,
  "me.taskAlerts": { form: org.saveTaskNotificationPrefs },
  "me.chatAlerts": { form: notif.saveNotificationPrefs },
  "me.deleteAccount": account.requestAccountDeletionAction, // (reason?) → signed out everywhere; admin finishes it
  // thread screen: Following toggle (thread_follows); "Also send to #channel" goes through chat.send's alsoToChannel
  "chat.followThread": chat.followThreadAction,
};

export async function POST(req: Request) {
  if (!req.headers.get("content-type")?.includes("application/json")) return Response.json({ error: "JSON only" }, { status: 415 });
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const body = (await req.json().catch(() => null)) as { action?: string; args?: unknown[] } | null;
  const fn = body?.action ? ACTIONS[body.action] : undefined;
  if (!fn || !Object.hasOwn(ACTIONS, body!.action!)) return Response.json({ error: "Unknown action" }, { status: 404 });
  const args = Array.isArray(body!.args) ? body!.args : [];
  try {
    const result = typeof fn === "function" ? await (fn as (...x: unknown[]) => Promise<unknown>)(...args) : await fn.form(toForm((args[0] ?? {}) as Record<string, unknown>));
    return Response.json({ result: result ?? { ok: true } });
  } catch (err) {
    if (err && typeof err === "object" && "digest" in err && String((err as { digest: unknown }).digest).startsWith("NEXT_REDIRECT")) return Response.json({ error: "unauthorized" }, { status: 401 });
    return Response.json({ error: err instanceof Error ? err.message : "Failed" }, { status: 400 });
  }
}
