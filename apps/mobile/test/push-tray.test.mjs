import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  clearActiveNotificationTarget,
  dismissNotificationsForConversation,
  dismissNotificationsForIds,
  dismissNotificationsForThread,
  dismissReadConversationNotifications,
  parseNotificationTarget,
  setActiveNotificationTarget,
  shouldPresentForegroundNotification,
} from "../src/lib/push-tray.ts";

const CONV_A = "11111111-1111-1111-1111-111111111111";
const CONV_B = "22222222-2222-2222-2222-222222222222";
const MSG_1 = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const MSG_2 = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const THREAD_1 = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const LEAD_1 = "dddddddd-dddd-dddd-dddd-dddddddddddd";

function makeTray(initial) {
  const presented = new Map(
    initial.map((n) => [
      n.id,
      {
        request: {
          identifier: n.id,
          content: { data: n.data ?? {} },
        },
      },
    ]),
  );
  const dismissed = [];
  const api = {
    async getPresentedNotificationsAsync() {
      return [...presented.values()];
    },
    async dismissNotificationAsync(identifier) {
      dismissed.push(identifier);
      presented.delete(identifier);
    },
  };
  return { api, presented, dismissed };
}

describe("push-tray: URL parsing", () => {
  it("parses conversation, message/thread, lead, and non-chat URLs", () => {
    assert.deepEqual(parseNotificationTarget(`/chat/${CONV_A}`), { kind: "chat", conversationId: CONV_A, messageId: null });
    assert.deepEqual(parseNotificationTarget(`/chat/${CONV_A.toUpperCase()}?m=${MSG_1}`), {
      kind: "chat",
      conversationId: CONV_A,
      messageId: MSG_1,
    });
    assert.deepEqual(parseNotificationTarget(`/leads?id=${LEAD_1}`), { kind: "lead", leadId: LEAD_1 });
    assert.deepEqual(parseNotificationTarget("/tasks?t=JD-12"), { kind: "other" });
    assert.deepEqual(parseNotificationTarget(null), { kind: "other" });
  });
});

describe("push-tray: dismissing already-read OS notifications", () => {
  it("dismisses all presented notifications for a read conversation without touching other chats or leads", async () => {
    const tray = makeTray([
      { id: "n1", data: { id: "db-1", kind: "chat.dm", url: `/chat/${CONV_A}?m=${MSG_1}` } },
      { id: "n2", data: { id: "db-2", kind: "chat.mention", url: `/chat/${CONV_A}?m=${MSG_2}` } },
      { id: "n3", data: { id: "db-3", kind: "chat.reaction", url: `/chat/${CONV_A}?m=${MSG_1}` } },
      { id: "n4", data: { id: "db-4", kind: "chat.dm", url: `/chat/${CONV_B}?m=${MSG_1}` } },
      { id: "n5", data: { id: "db-5", kind: "lead.new", url: `/leads?id=${LEAD_1}` } },
    ]);

    const count = await dismissNotificationsForConversation(CONV_A, tray.api);
    assert.equal(count, 3);
    assert.deepEqual(tray.dismissed.sort(), ["n1", "n2", "n3"]);
    assert.deepEqual([...tray.presented.keys()].sort(), ["n4", "n5"]);
  });

  it("matches conversationId case-insensitively", async () => {
    const tray = makeTray([{ id: "n1", data: { kind: "chat.dm", url: `/chat/${CONV_A.toUpperCase()}?m=${MSG_1}` } }]);
    const count = await dismissNotificationsForConversation(CONV_A.toLowerCase(), tray.api);
    assert.equal(count, 1);
    assert.equal(tray.presented.size, 0);
  });

  it("dismisses only matching thread notifications when opening a thread", async () => {
    const tray = makeTray([
      { id: "n1", data: { kind: "chat.thread", url: `/chat/${CONV_A}?m=${THREAD_1}` } },
      { id: "n2", data: { kind: "chat.mention", url: `/chat/${CONV_A}?m=${THREAD_1}` } },
      { id: "n3", data: { kind: "chat.dm", url: `/chat/${CONV_A}?m=${MSG_1}` } }, // channel msg, different root
      { id: "n4", data: { kind: "chat.thread", url: `/chat/${CONV_B}?m=${MSG_2}` } },
    ]);

    const count = await dismissNotificationsForThread(THREAD_1, tray.api);
    assert.equal(count, 2);
    assert.deepEqual(tray.dismissed.sort(), ["n1", "n2"]);
    assert.deepEqual([...tray.presented.keys()].sort(), ["n3", "n4"]);
  });

  it("syncs against conversations list: dismisses read chats (unread=0, mentions=0), keeps unread chats and other-org chats", async () => {
    const CONV_OTHER_ORG = "33333333-3333-3333-3333-333333333333";
    const tray = makeTray([
      { id: "n1", data: { kind: "chat.dm", url: `/chat/${CONV_A}?m=${MSG_1}` } },
      { id: "n2", data: { kind: "chat.reaction", url: `/chat/${CONV_A}?m=${MSG_1}` } },
      { id: "n3", data: { kind: "chat.mention", url: `/chat/${CONV_B}?m=${MSG_2}` } },
      { id: "n4", data: { kind: "chat.dm", url: `/chat/${CONV_OTHER_ORG}?m=${MSG_1}` } },
      { id: "n5", data: { kind: "lead.assigned", url: `/leads?id=${LEAD_1}` } },
    ]);

    // Active org reports CONV_A is fully read, CONV_B still has 1 unread mention; CONV_OTHER_ORG is not in active org
    const count = await dismissReadConversationNotifications(
      [
        { id: CONV_A, unread: 0, mentions: 0 },
        { id: CONV_B, unread: 0, mentions: 1 },
      ],
      tray.api,
    );

    assert.equal(count, 2);
    assert.deepEqual(tray.dismissed.sort(), ["n1", "n2"]);
    assert.deepEqual([...tray.presented.keys()].sort(), ["n3", "n4", "n5"]);
  });

  it("dismisses OS tray notifications by server notification id (Activity read / Mark all read)", async () => {
    const tray = makeTray([
      { id: "n1", data: { id: "srv-1", kind: "chat.reaction", url: `/chat/${CONV_A}?m=${MSG_1}` } },
      { id: "n2", data: { id: "srv-2", kind: "task.assigned", url: "/tasks?t=JD-5" } },
      { id: "n3", data: { id: "srv-3", kind: "lead.new", url: `/leads?id=${LEAD_1}` } },
    ]);

    const count = await dismissNotificationsForIds(["srv-1", "srv-2"], tray.api);
    assert.equal(count, 2);
    assert.deepEqual(tray.dismissed.sort(), ["n1", "n2"]);
    assert.deepEqual([...tray.presented.keys()], ["n3"]);
  });

  it("handles empty tray and dismissal errors gracefully without throwing", async () => {
    const failingApi = {
      async getPresentedNotificationsAsync() {
        return [{ request: { identifier: "n1", content: { data: { url: `/chat/${CONV_A}` } } } }];
      },
      async dismissNotificationAsync() {
        throw new Error("OS error");
      },
    };
    const count = await dismissNotificationsForConversation(CONV_A, failingApi);
    assert.equal(count, 0);
  });
});

describe("push-tray: foreground notification suppression", () => {
  it("suppresses banner and OS list when user is actively viewing that conversation", () => {
    setActiveNotificationTarget({ conversationId: CONV_A });
    const decision = shouldPresentForegroundNotification({ url: `/chat/${CONV_A}?m=${MSG_1}`, kind: "chat.dm" }, true);
    assert.deepEqual(decision, { shouldPlaySound: false, shouldSetBadge: false, shouldShowBanner: false, shouldShowList: false });
    clearActiveNotificationTarget({ conversationId: CONV_A });
  });

  it("shows notification when viewing a different conversation", () => {
    setActiveNotificationTarget({ conversationId: CONV_A });
    const decision = shouldPresentForegroundNotification({ url: `/chat/${CONV_B}?m=${MSG_1}`, kind: "chat.dm" }, true);
    assert.deepEqual(decision, { shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true });
    clearActiveNotificationTarget({ conversationId: CONV_A });
  });

  it("suppresses thread notification when viewing that thread, but shows other threads/channel messages", () => {
    setActiveNotificationTarget({ conversationId: CONV_A, threadRootId: THREAD_1 });
    assert.equal(
      shouldPresentForegroundNotification({ url: `/chat/${CONV_A}?m=${THREAD_1}`, kind: "chat.thread" }, true).shouldShowBanner,
      false,
    );
    assert.equal(
      shouldPresentForegroundNotification({ url: `/chat/${CONV_A}?m=${MSG_2}`, kind: "chat.dm" }, true).shouldShowBanner,
      true,
    );
    clearActiveNotificationTarget({ conversationId: CONV_A, threadRootId: THREAD_1 });
  });

  it("does not suppress if app is not active or clearing uses stale target", () => {
    setActiveNotificationTarget({ conversationId: CONV_A });
    // Clearing a different conversation does NOT clear CONV_A
    clearActiveNotificationTarget({ conversationId: CONV_B });
    assert.equal(
      shouldPresentForegroundNotification({ url: `/chat/${CONV_A}?m=${MSG_1}`, kind: "chat.dm" }, true).shouldShowBanner,
      false,
    );
    // App not active -> do not suppress
    assert.equal(
      shouldPresentForegroundNotification({ url: `/chat/${CONV_A}?m=${MSG_1}`, kind: "chat.dm" }, false).shouldShowBanner,
      true,
    );
    clearActiveNotificationTarget({ conversationId: CONV_A });
  });
});
