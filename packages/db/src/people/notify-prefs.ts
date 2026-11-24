/**
 * Settings → Notifications grid (Desktop / Mobile / Email per type). Pure data + helpers, no database access.
 *
 * Each row is one of the existing on/off columns in notification_prefs (dms, mentions, taskAssigned, …).
 * The row's column still decides whether a notification is made at all (the bell in Connect).
 * desktop_off / mobile_off list the rows the person doesn't want pushed to that kind of device.
 * Lead alerts are never in the grid — they always go through (Phase 1 rule).
 */
export const NOTIFY_TYPES = {
  dms: ["chat.dm"],
  mentions: ["chat.mention"],
  threadReplies: ["chat.thread"],
  keywords: ["chat.keyword"],
  allChannelMessages: ["chat.message"],
  taskAssigned: ["task.assigned", "task.completed", "task.unblocked", "task.automation"],
  taskDueSoon: ["task.due_soon"],
  taskOverdue: ["task.overdue"],
  taskComments: ["task.comment", "task.mention"],
  taskReview: ["task.review", "task.sent_back", "task.approved"],
  reactions: ["chat.reaction"],
} as const satisfies Record<string, readonly string[]>;

export type NotifyType = keyof typeof NOTIFY_TYPES;

/**
 * Types whose desktop / phone pushes start off (the bell still shows them). New prefs rows get these in
 * desktop_off / mobile_off from the column default (migration 0020); this list covers people with no row yet.
 * Their in-app column is separate: turning both devices off doesn't stop them in Activity.
 */
export const DEFAULT_PUSH_OFF: readonly NotifyType[] = ["reactions"];
export const isPushOptIn = (k: NotifyType) => DEFAULT_PUSH_OFF.includes(k);
export const NOTIFY_TYPE_KEYS = Object.keys(NOTIFY_TYPES) as NotifyType[];
export const isNotifyType = (k: string): k is NotifyType => k in NOTIFY_TYPES;

/** The grid row a notification kind belongs to (null = not in the grid, e.g. lead alerts or system tests). */
export function notifyTypeOf(kind: string): NotifyType | null {
  for (const k of NOTIFY_TYPE_KEYS) if ((NOTIFY_TYPES[k] as readonly string[]).includes(kind)) return k;
  return null;
}

/** May this notification be pushed to a desktop/browser or a phone? Kinds outside the grid always may. */
export function pushAllowed(prefs: { desktopOff?: string[] | null; mobileOff?: string[] | null } | null | undefined, kind: string, device: "desktop" | "mobile"): boolean {
  const t = notifyTypeOf(kind);
  if (!t) return true;
  const off = prefs ? (device === "desktop" ? prefs.desktopOff : prefs.mobileOff) : null;
  return !((off ?? DEFAULT_PUSH_OFF) as readonly string[]).includes(t);
}
