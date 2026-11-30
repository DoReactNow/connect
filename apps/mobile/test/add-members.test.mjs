import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  availablePeopleToAdd,
  canAddMembersToConversation,
  toggleMemberSelection,
} from "../src/lib/add-members.ts";

describe("add-members: permission rules", () => {
  it("allows any joined member in a group or public channel", () => {
    assert.equal(canAddMembersToConversation({ kind: "group", joined: true, orgRole: "member", channelRole: null }), true);
    assert.equal(canAddMembersToConversation({ kind: "channel", joined: true, orgRole: "member", channelRole: "member" }), true);
  });

  it("allows only org owner/admin or channel admin in a private channel", () => {
    assert.equal(canAddMembersToConversation({ kind: "private", joined: true, orgRole: "member", channelRole: "member" }), false);
    assert.equal(canAddMembersToConversation({ kind: "private", joined: true, orgRole: "member", channelRole: null }), false);
    assert.equal(canAddMembersToConversation({ kind: "private", joined: true, orgRole: "member", channelRole: "admin" }), true);
    assert.equal(canAddMembersToConversation({ kind: "private", joined: true, orgRole: "admin", channelRole: "member" }), true);
    assert.equal(canAddMembersToConversation({ kind: "private", joined: true, orgRole: "owner", channelRole: "member" }), true);
  });

  it("forbids DMs, unjoined conversations, and unknown kinds", () => {
    assert.equal(canAddMembersToConversation({ kind: "dm", joined: true, orgRole: "owner", channelRole: "admin" }), false);
    assert.equal(canAddMembersToConversation({ kind: "channel", joined: false, orgRole: "owner", channelRole: "admin" }), false);
    assert.equal(canAddMembersToConversation({ kind: "group", joined: false, orgRole: "admin", channelRole: null }), false);
    assert.equal(canAddMembersToConversation({ kind: null, joined: true, orgRole: "owner", channelRole: null }), false);
  });
});

describe("add-members: filtering and search", () => {
  const people = [
    { id: "u1", name: "Ravi Kumar", email: "ravi@jdfusion.in", role: "member" },
    { id: "u2", name: "Ananya Sharma", email: "ananya@jdfusion.in", role: "admin" },
    { id: "u3", name: "Guest User", email: "guest@ext.com", role: "guest" },
    { id: "u4", name: "Daisy Cole", email: "daisy.cole@tagoreautoparts.com", role: "member" },
    { id: "u5", name: "Ed Roger", email: "ed.roger@tagoreautoparts.com", role: "member" },
  ];

  it("excludes current members and guests, and sorts alphabetically", () => {
    const res = availablePeopleToAdd(people, ["u1"], "");
    assert.deepEqual(
      res.map((p) => p.id),
      ["u2", "u4", "u5"],
    );
  });

  it("filters case-insensitively by name or email with trimmed query", () => {
    assert.deepEqual(
      availablePeopleToAdd(people, [], "  daisy ").map((p) => p.id),
      ["u4"],
    );
    assert.deepEqual(
      availablePeopleToAdd(people, [], "tagoreautoparts").map((p) => p.id),
      ["u4", "u5"],
    );
  });

  it("returns empty when all non-guest members are already in the group", () => {
    assert.deepEqual(availablePeopleToAdd(people, ["u1", "u2", "u4", "u5"], ""), []);
  });
});

describe("add-members: selection toggling", () => {
  it("adds and removes ids without mutating original array", () => {
    const start = ["u1"];
    const added = toggleMemberSelection(start, "u2");
    assert.deepEqual(start, ["u1"]);
    assert.deepEqual(added, ["u1", "u2"]);
    assert.deepEqual(toggleMemberSelection(added, "u1"), ["u2"]);
  });

  it("enforces max selection limit", () => {
    const full = Array.from({ length: 50 }, (_, i) => `u${i}`);
    assert.deepEqual(toggleMemberSelection(full, "u999"), full);
    // Deselecting still works at cap
    assert.equal(toggleMemberSelection(full, "u0").length, 49);
  });
});

