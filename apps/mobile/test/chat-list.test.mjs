import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildMobileChatSections,
  compareConversations,
  matchesChatFilter,
} from "../src/lib/chat-list.ts";

const conv = (overrides) => ({
  id: "c1",
  kind: "dm",
  name: null,
  section_id: null,
  unread: 0,
  mentions: 0,
  muted: false,
  last_body: "hi",
  last_kind: "text",
  last_author: "u2",
  last_message_at: "2026-12-01T10:00:00.000Z",
  member_ids: ["u1", "u2"],
  ...overrides,
});

const titleOf = (c) => c.name ?? c.id;

describe("chat-list: unread → muted unread → read, newest first in each", () => {
  it("merges channels, groups, and DMs into one list: unread first, then read, newest first in each", () => {
    const chOldUnread = conv({ id: "ch-sales", kind: "channel", name: "sales", unread: 4, last_message_at: "2026-12-01T08:00:00.000Z" });
    const dmNewRead = conv({ id: "dm-amit", kind: "dm", name: "Amit", unread: 0, last_message_at: "2026-12-01T12:00:00.000Z" });
    const grpMidUnread = conv({ id: "grp-1", kind: "group", name: "Night Ops", unread: 2, mentions: 1, last_message_at: "2026-12-01T10:30:00.000Z" });
    const privNewerRead = conv({ id: "ch-priv", kind: "private", name: "managers", unread: 0, last_message_at: "2026-12-01T11:00:00.000Z" });

    const sections = buildMobileChatSections({
      conversations: [chOldUnread, dmNewRead, grpMidUnread, privNewerRead],
      pinnedIds: [],
      sections: [],
      filter: "all",
      query: "",
      titleOf,
    });

    assert.equal(sections.length, 1);
    assert.equal(sections[0].key, "chats");
    assert.equal(sections[0].title, undefined); // seamless list when no pinned/custom sections
    // Unread (10:30 group, 08:00 channel) before read (12:00 DM, 11:00 private)
    assert.deepEqual(
      sections[0].items.map((x) => x.id),
      ["grp-1", "ch-sales", "dm-amit", "ch-priv"],
    );
  });

  it("reads the server's Postgres time format as strict ISO (the phone's engine can't parse the raw form)", async () => {
    const { toIsoTime } = await import("@connect/shared/chat-order");
    assert.equal(toIsoTime("2026-11-25 17:51:18.715+00"), "2026-11-25T17:51:18.715+00:00");
    assert.equal(toIsoTime("2026-11-25 17:51:18+05:30"), "2026-11-25T17:51:18+05:30");
    assert.equal(toIsoTime("2026-11-25T17:51:18.715Z"), "2026-11-25T17:51:18.715Z");
    assert.equal(toIsoTime("2026-11-25 17:51:18.709843+00"), "2026-11-25T17:51:18.709+00:00");
    // Sorted by real time even in that format: 10:44 today beats last Tuesday
    const older = conv({ id: "old", last_message_at: "2026-12-01 09:00:00.000+00" });
    const newer = conv({ id: "new", last_message_at: "2026-12-07 05:14:00.000+00" });
    assert.deepEqual([older, newer].sort((x, y) => compareConversations(x, y, titleOf)).map((x) => x.id), ["new", "old"]);
  });

  it("puts unread muted chats after unread ones and before read ones; a mention in a muted chat counts as unread", () => {
    const readNewest = conv({ id: "read", unread: 0, last_message_at: "2026-12-01T12:00:00.000Z" });
    const mutedUnreadNew = conv({ id: "muted-new", kind: "channel", name: "breaks", unread: 9, muted: true, last_message_at: "2026-12-01T11:30:00.000Z" });
    const mutedUnreadOld = conv({ id: "muted-old", kind: "channel", name: "attendance", unread: 3, muted: true, last_message_at: "2026-12-01T09:00:00.000Z" });
    const unreadOld = conv({ id: "unread", unread: 1, last_message_at: "2026-12-01T08:00:00.000Z" });
    const mutedMention = conv({ id: "muted-mention", kind: "channel", name: "sales", unread: 2, mentions: 1, muted: true, last_message_at: "2026-12-01T07:00:00.000Z" });
    const mutedRead = conv({ id: "muted-read", kind: "channel", name: "general", unread: 0, muted: true, last_message_at: "2026-12-01T11:00:00.000Z" });

    const sorted = [readNewest, mutedUnreadNew, mutedUnreadOld, unreadOld, mutedMention, mutedRead].sort((x, y) => compareConversations(x, y, titleOf));
    assert.deepEqual(
      sorted.map((x) => x.id),
      ["unread", "muted-mention", "muted-new", "muted-old", "read", "muted-read"],
    );
  });

  it("places conversations with no messages after active ones, sorted alphabetically", () => {
    const active = conv({ id: "a", name: "zebra", last_message_at: "2026-12-01T01:00:00.000Z" });
    const emptyB = conv({ id: "b", kind: "channel", name: "beta", last_message_at: null });
    const emptyA = conv({ id: "c", kind: "channel", name: "alpha", last_message_at: null });

    const sorted = [active, emptyB, emptyA].sort((x, y) => compareConversations(x, y, titleOf));
    assert.deepEqual(
      sorted.map((x) => x.id),
      ["a", "c", "b"],
    );
  });
});

describe("chat-list: pinned chats & custom sections", () => {
  it("keeps manually pinned chats at the top in pin order, custom sections next (recency sorted), then fluid list", () => {
    const cPinned1 = conv({ id: "p1", kind: "channel", name: "general", last_message_at: "2026-12-01T01:00:00.000Z" });
    const cPinned2 = conv({ id: "p2", kind: "dm", name: "Boss", last_message_at: "2026-12-01T02:00:00.000Z" });
    const cSecOld = conv({ id: "s1", kind: "dm", name: "Client 1", section_id: "sec-1", last_message_at: "2026-12-01T05:00:00.000Z" });
    const cSecNew = conv({ id: "s2", kind: "channel", name: "vip", section_id: "sec-1", last_message_at: "2026-12-01T09:00:00.000Z" });
    const cFluid1 = conv({ id: "f1", kind: "group", name: "Team", last_message_at: "2026-12-01T11:00:00.000Z" });
    const cFluid2 = conv({ id: "f2", kind: "dm", name: "Karan", section_id: "deleted-sec", last_message_at: "2026-12-01T07:00:00.000Z" });

    const sections = buildMobileChatSections({
      conversations: [cPinned1, cPinned2, cSecOld, cSecNew, cFluid1, cFluid2],
      pinnedIds: ["p2", "p1"],
      sections: [
        { id: "sec-1", name: "VIP", position: 0 },
        { id: "sec-empty", name: "Empty", position: 1 },
      ],
      filter: "all",
      query: "",
      titleOf,
      chatsTitle: "Chats",
      pinnedTitle: "Pinned",
    });

    assert.deepEqual(
      sections.map((s) => ({ key: s.key, title: s.title, ids: s.items.map((x) => x.id) })),
      [
        { key: "pinned", title: "Pinned", ids: ["p2", "p1"] },
        { key: "sec:sec-1", title: "VIP", ids: ["s2", "s1"] },
        { key: "chats", title: "Chats", ids: ["f1", "f2"] },
      ],
    );
  });

  it("pinned takes precedence if a pinned chat also belongs to a custom section", () => {
    const both = conv({ id: "p1", name: "PinnedInSec", section_id: "sec-1" });
    const sections = buildMobileChatSections({
      conversations: [both],
      pinnedIds: ["p1"],
      sections: [{ id: "sec-1", name: "Folder", position: 0 }],
      filter: "all",
      query: "",
      titleOf,
      pinnedTitle: "Pinned",
    });
    assert.equal(sections.length, 1);
    assert.equal(sections[0].key, "pinned");
  });
});

describe("chat-list: filters and search", () => {
  const ch = conv({ id: "c", kind: "channel", name: "general", unread: 1, mentions: 0 });
  const priv = conv({ id: "p", kind: "private", name: "ops", unread: 0, mentions: 2 });
  const grp = conv({ id: "g", kind: "group", name: "Sales Group", unread: 3, mentions: 0 });
  const dm = conv({ id: "d", kind: "dm", name: "Ravi", unread: 0, mentions: 0 });
  const all = [ch, priv, grp, dm];

  it("filters by all, unread, mentions, channels, groups, and dms", () => {
    assert.deepEqual(all.filter((x) => matchesChatFilter(x, "all")).map((x) => x.id), ["c", "p", "g", "d"]);
    assert.deepEqual(all.filter((x) => matchesChatFilter(x, "unread")).map((x) => x.id), ["c", "g"]);
    assert.deepEqual(all.filter((x) => matchesChatFilter(x, "mentions")).map((x) => x.id), ["p"]);
    assert.deepEqual(all.filter((x) => matchesChatFilter(x, "channels")).map((x) => x.id), ["c", "p"]);
    assert.deepEqual(all.filter((x) => matchesChatFilter(x, "groups")).map((x) => x.id), ["g"]);
    assert.deepEqual(all.filter((x) => matchesChatFilter(x, "dms")).map((x) => x.id), ["d"]);
  });

  it("combines filter and case-insensitive search query", () => {
    const sections = buildMobileChatSections({
      conversations: all,
      pinnedIds: [],
      sections: [],
      filter: "channels",
      query: "  OPS ",
      titleOf,
    });
    assert.equal(sections.length, 1);
    assert.deepEqual(sections[0].items.map((x) => x.id), ["p"]);
  });
});

