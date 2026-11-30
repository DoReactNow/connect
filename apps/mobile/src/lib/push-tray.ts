/**
 * Pure OS-notification-tray matching, cleanup, and foreground suppression helpers.
 * Kept free of Expo/RN runtime imports so Node unit tests can exercise every edge case directly.
 */

export type PresentedNotificationLike = {
  request: {
    identifier: string;
    content: {
      data?: Record<string, unknown> | null;
    };
  };
};

export interface TrayNotificationApi {
  getPresentedNotificationsAsync(): Promise<PresentedNotificationLike[]>;
  dismissNotificationAsync(identifier: string): Promise<void>;
}

export type ParsedNotificationTarget =
  | { kind: "chat"; conversationId: string; messageId: string | null }
  | { kind: "lead"; leadId: string }
  | { kind: "other" };

export type ActiveNotificationTarget = {
  conversationId: string;
  threadRootId?: string | null;
};

export type ForegroundNotificationBehavior = {
  shouldPlaySound: boolean;
  shouldSetBadge: boolean;
  shouldShowBanner: boolean;
  shouldShowList: boolean;
};

const SHOW_FOREGROUND: ForegroundNotificationBehavior = {
  shouldPlaySound: true,
  shouldSetBadge: false,
  shouldShowBanner: true,
  shouldShowList: true,
};

const SUPPRESS_FOREGROUND: ForegroundNotificationBehavior = {
  shouldPlaySound: false,
  shouldSetBadge: false,
  shouldShowBanner: false,
  shouldShowList: false,
};

let activeTarget: { conversationId: string; threadRootId: string | null } | null = null;

/** Parse a server notification URL (`/chat/<id>?m=<msg>`, `/leads?id=<id>`, ...). */
export function parseNotificationTarget(url: string | null | undefined): ParsedNotificationTarget {
  if (!url || typeof url !== "string") return { kind: "other" };
  const chat = url.match(/^\/chat\/([0-9a-f-]{36})/i);
  if (chat) {
    const msg = url.match(/[?&]m=([0-9a-f-]{36})/i)?.[1] ?? null;
    return { kind: "chat", conversationId: chat[1]!.toLowerCase(), messageId: msg ? msg.toLowerCase() : null };
  }
  const lead = url.match(/^\/leads\?id=([0-9a-f-]{36})/i);
  if (lead) return { kind: "lead", leadId: lead[1]!.toLowerCase() };
  return { kind: "other" };
}

function dataOf(item: PresentedNotificationLike): Record<string, unknown> {
  const d = item.request?.content?.data;
  return d && typeof d === "object" ? d : {};
}

async function dismissMatching(
  api: TrayNotificationApi,
  predicate: (item: PresentedNotificationLike, data: Record<string, unknown>, target: ParsedNotificationTarget) => boolean,
): Promise<number> {
  let presented: PresentedNotificationLike[];
  try {
    presented = await api.getPresentedNotificationsAsync();
  } catch {
    return 0;
  }
  if (!presented.length) return 0;

  let dismissed = 0;
  await Promise.all(
    presented.map(async (item) => {
      const id = item.request?.identifier;
      if (!id) return;
      const data = dataOf(item);
      const target = parseNotificationTarget(typeof data.url === "string" ? data.url : null);
      if (!predicate(item, data, target)) return;
      try {
        await api.dismissNotificationAsync(id);
        dismissed++;
      } catch {
        // Best-effort OS tray cleanup; ignore platform dismissal failures.
      }
    }),
  );
  return dismissed;
}

/** Dismiss all presented OS notifications belonging to a conversation. */
export async function dismissNotificationsForConversation(conversationId: string, api: TrayNotificationApi): Promise<number> {
  if (!conversationId) return 0;
  const want = conversationId.toLowerCase();
  return dismissMatching(api, (_item, _data, target) => target.kind === "chat" && target.conversationId === want);
}

/** Dismiss all presented OS notifications belonging to a specific thread root. */
export async function dismissNotificationsForThread(threadRootId: string, api: TrayNotificationApi): Promise<number> {
  if (!threadRootId) return 0;
  const want = threadRootId.toLowerCase();
  return dismissMatching(api, (_item, _data, target) => target.kind === "chat" && target.messageId === want);
}

/**
 * Dismiss OS notifications for conversations that the active org reports as completely read.
 * Conversations not present in `conversations` (e.g. another org) are left untouched.
 */
export async function dismissReadConversationNotifications(
  conversations: { id: string; unread: number; mentions?: number }[],
  api: TrayNotificationApi,
): Promise<number> {
  if (!conversations.length) return 0;
  const readIds = new Set(
    conversations.filter((c) => c.unread <= 0 && (c.mentions ?? 0) <= 0).map((c) => c.id.toLowerCase()),
  );
  if (!readIds.size) return 0;
  return dismissMatching(api, (_item, _data, target) => target.kind === "chat" && readIds.has(target.conversationId));
}

/** Dismiss presented OS notifications matching specific server notification IDs (`data.id`). */
export async function dismissNotificationsForIds(notificationIds: string[], api: TrayNotificationApi): Promise<number> {
  const clean = notificationIds.filter((x) => typeof x === "string" && x.length > 0);
  if (!clean.length) return 0;
  const wanted = new Set(clean);
  return dismissMatching(api, (_item, data) => typeof data.id === "string" && wanted.has(data.id));
}

/** Record which chat or thread screen is currently focused so duplicate pushes aren't shown in foreground. */
export function setActiveNotificationTarget(target: ActiveNotificationTarget) {
  activeTarget = {
    conversationId: target.conversationId.toLowerCase(),
    threadRootId: target.threadRootId ? target.threadRootId.toLowerCase() : null,
  };
}

/** Clear the active screen target only if it matches the leaving screen (prevents stale cleanup races). */
export function clearActiveNotificationTarget(target: ActiveNotificationTarget) {
  if (!activeTarget) return;
  const convMatch = activeTarget.conversationId === target.conversationId.toLowerCase();
  const threadMatch = activeTarget.threadRootId === (target.threadRootId ? target.threadRootId.toLowerCase() : null);
  if (convMatch && threadMatch) activeTarget = null;
}

/** Decide whether a push arriving while the app is open should show a banner / stay in the OS tray. */
export function shouldPresentForegroundNotification(
  data: { url?: string | null; kind?: string | null } | null | undefined,
  appActive: boolean,
): ForegroundNotificationBehavior {
  if (!appActive || !activeTarget) return SHOW_FOREGROUND;
  const target = parseNotificationTarget(data?.url);
  if (target.kind !== "chat" || target.conversationId !== activeTarget.conversationId) return SHOW_FOREGROUND;
  if (activeTarget.threadRootId) {
    return target.messageId === activeTarget.threadRootId ? SUPPRESS_FOREGROUND : SHOW_FOREGROUND;
  }
  if (data?.kind === "chat.thread") return SHOW_FOREGROUND;
  return SUPPRESS_FOREGROUND;
}

