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
import * as profile from "@/app/profile-actions";
import * as account from "@/app/account-actions";
import * as status from "@/app/(app)/status-actions";
import * as bookmarks from "@/app/(app)/chat/bookmark-actions";
import * as appearance from "@/app/(app)/settings/appearance-actions";
import * as peopleActions from "@/app/(app)/settings/people-actions";
import * as createOrg from "@/app/create-organisation/actions";
import { auth } from "@/lib/auth";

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
  "chat.addMembers": chat.addMembersAction, // (conversationId, userIds)
  "chat.deleteConversation": chat.deleteConversationAction, // (conversationId) channel / private channel / group, for everyone
  "chat.updateConversation": chat.updateConversationAction, // (conversationId, { name?, topic?, archived? }) channel info on the phone
  "chat.removeMember": chat.removeMemberAction, // (conversationId, userId) channel admins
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
  "chat.report": chat.reportAction, // ({ messageId? , userId?, reason, note? })
  "chat.block": chat.blockAction, // (userId, on)
  "chat.forward": chat.forwardMessageAction, // ({ messageId, conversationIds, note? })
  // leads
  "lead.update": leads.updateLeadAction,
  "lead.logReply": leads.logReplyAction,
  "lead.callStart": leads.startCallAction, // (leadId, incoming?) tap to call: shows the number, starts the timer
  "lead.text": leads.sendTextAction, // (leadId, text, sendId, fileIds?)
  "lead.aiPause": leads.pauseAiAction, // (leadId, paused)
  "lead.callAnswer": leads.answerCallAction, // (leadId, "still_talking" | "spoke" | "no_answer" | "wrong_number")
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
  // Phone parity group B (2026-12-09): board moves, blocked-by, ask for a new date, projects, automations, templates
  "task.move": tasks.moveTaskAction, // (id, status, position) board "Move to…"
  "task.blockedBy": tasks.blockedByAction, // (id, otherKey e.g. "JD-12", on)
  "task.requestChange": tasks.requestChangeAction, // (id, { type: "more_time"|"need_info"|"blocked"|"cant_do", reason, proposedDue? })
  "task.resolveChange": tasks.resolveChangeAction, // (id, accept)
  "project.save": tasks.saveProjectAction, // ({ id?, name, description?, color?, visibility, teamId?, memberIds?, fields? })
  "project.archive": tasks.archiveProjectAction, // (id, archived)
  "project.favourite": (id: string, on: boolean) => pins.setPinAction("project", id, on), // ★ favourite projects
  "automation.save": tasks.saveAutomationAction, // ({ id?, name, projectId?, rule, enabled? }) owners, admins, managers
  "automation.delete": tasks.deleteAutomationAction, // (id)
  "template.save": tasks.saveTemplateAction, // ({ name, projectId?, data })
  "template.delete": tasks.deleteTemplateAction, // (id)
  "template.list": tasks.listTemplatesAction,
  // home + activity
  "home.snooze": home.snoozeAction,
  "activity.read": home.markNotificationsRead,
  // personal settings (form-based on the web)
  "me.personal": { form: org.savePersonal },
  "me.name": { form: profile.saveProfile }, // form field "name" (Edit profile on the phone)
  "me.theme": org.saveTheme,
  "me.taskAlerts": { form: org.saveTaskNotificationPrefs },
  "me.chatAlerts": { form: notif.saveNotificationPrefs },
  "me.deletionPlan": account.deletionPlanAction, // organisations that close or get a new owner, shown before deleting
  "me.deleteAccount": account.requestAccountDeletionAction, // (reason?) → signed out everywhere; admin finishes it
  // thread screen: Following toggle (thread_follows); "Also send to #channel" goes through chat.send's alsoToChannel
  "chat.followThread": chat.followThreadAction,
  // Status (R2-3): ({ status, text?, emoji?, clearAfter: "30m"|"1h"|"4h"|"today"|"week"|"never" }) + out of office
  "me.setStatus": status.setStatusAction,
  "me.ooo": status.setOutOfOfficeAction, // ({ until: "YYYY-MM-DD", message? })
  "me.oooClear": status.clearOutOfOfficeAction,
  // Quiet hours on the phone: on/off (times + days go through "me.chatAlerts")
  "me.notifyCell": notif.setNotifyCell, // (type, "mobile", on) — the phone's DMs / mentions / threads switches
  "me.notifyFlag": notif.setNotifyFlag, // ("dndEnabled", on)
  // Channel bookmarks
  "chat.bookmarks": bookmarks.listBookmarksAction, // (conversationId)
  "chat.bookmarkAdd": bookmarks.addBookmarkAction, // ({ conversationId, url, title? })
  "chat.bookmarkRename": bookmarks.renameBookmarkAction, // (id, title)
  "chat.bookmarkRemove": bookmarks.removeBookmarkAction, // (id)
  "chat.bookmarkReorder": bookmarks.reorderBookmarksAction, // (conversationId, ids)
  // Message features round 2: scheduled send (R2-1), polls (R2-2), edit history, translate, file links, custom emoji
  "chat.schedule": chat.scheduleMessageAction, // ({ conversationId, body, when, threadRootId? })
  "chat.scheduled": chat.myScheduledAction, // (conversationId?)
  "chat.scheduleUpdate": chat.updateScheduledAction, // (id, { body?, when? })
  "chat.scheduleCancel": chat.cancelScheduledAction, // (id)
  "chat.scheduleSendNow": chat.sendScheduledNowAction, // (id)
  "chat.pollCreate": chat.createPollAction, // ({ conversationId, question, options, multiple?, anonymous?, closesAt? })
  "chat.pollVote": chat.votePollAction, // (pollId, optionIds)
  "chat.pollClose": chat.closePollAction, // (pollId)
  "chat.pollMine": chat.myPollVotesAction, // (pollId)
  "chat.edits": chat.messageEditsAction, // (messageId)
  "chat.translate": chat.translateMessageAction, // (messageId, "en" | "hi")
  "chat.fileLink": chat.fileLinkAction, // (attachmentId) → { url } for the in-app browser
  "chat.emojiDelete": chat.deleteCustomEmojiAction, // (name) owners/admins
  // Appearance (R2-10): saved on the account, same as Settings → Appearance on the web
  "me.density": appearance.saveDensity, // ("comfortable" | "compact")
  "me.textSize": appearance.saveTextSize, // ("small" | "default" | "large")
  "me.language": appearance.saveLanguage, // ("en" | "hi")
  "me.accent": appearance.saveAccent, // ("indigo" | "blue" | "green" | "amber" | "rose")
  // Phone parity group C (2026-12-09)
  "home.week": home.weekAction, // (offset) → 7 days with tasks due (Home → This week, ‹ ›)
  "home.catchUp": home.catchUpAction, // (conversationId, threadRootId?) → AI summary of the unread messages
  "home.dismissCatchUp": home.dismissCatchUpAction, // (conversationId, lastMessageAt)
  "home.threadRead": home.markThreadReadAction, // (rootId) Home → Threads you follow → Mark read
  "home.digest": home.setDigestAction, // ({ dailyDigest?, digestInApp?, digestEmail? })
  "me.keywords": notif.saveKeywords, // (["word", …]) keyword alerts
  "me.clock": appearance.saveClock, // ("12h" | "24h")
  "me.weekStart": appearance.saveWeekStart, // ("mon" | "sun")
  "me.signOutSession": peopleActions.revokeMySession, // (sessionId) — not this phone
  "me.signOutOthers": peopleActions.revokeMyOtherSessions, // every other browser and phone
  "org.checkSlug": createOrg.checkSlug, // (name or address) → { slug, ok, problem } — before you're in an organisation
  "org.create": createOrg.createOrgAction, // ({ name, slug, logo: null, template, teamSize, industry, myName? }) → opens it
};

const SESSION_ONLY = new Set(["me.name", "org.checkSlug", "org.create", "me.deletionPlan", "me.deleteAccount"]);

export async function POST(req: Request) {
  if (!req.headers.get("content-type")?.includes("application/json")) return Response.json({ error: "JSON only" }, { status: 415 });
  const body = (await req.json().catch(() => null)) as { action?: string; args?: unknown[] } | null;
  // Saving your name works before you're in an organisation (phone "What's your name?" comes first)
  if (body?.action && SESSION_ONLY.has(body.action)) {
    if (!(await auth.api.getSession({ headers: req.headers }))) return Response.json({ error: "unauthorized" }, { status: 401 });
  } else {
    const a = await apiAuth();
    if (a instanceof Response) return a;
  }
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
