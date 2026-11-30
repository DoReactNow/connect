import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildAssignItems, memberUserId } from "../src/lib/lead-assign.ts";

describe("lead-assign helper", () => {
  it("resolves userId from backend assignableMembers shape (userId only, no id)", () => {
    assert.equal(memberUserId({ userId: "u-1", name: "Ravi", email: "ravi@co.in" }), "u-1");
  });

  it("falls back to id when userId is absent and prefers userId when both exist", () => {
    assert.equal(memberUserId({ id: "u-2", name: "Priya" }), "u-2");
    assert.equal(memberUserId({ userId: "u-1", id: "u-legacy", name: "Ravi" }), "u-1");
  });

  it("returns null for missing or whitespace-only ids so undefined never leaks into rpc args", () => {
    assert.equal(memberUserId({ name: "Broken" }), null);
    assert.equal(memberUserId({ userId: "", id: "   ", name: "Empty" }), null);
    assert.equal(memberUserId({ userId: null, id: null, name: "Null" }), null);
  });

  it("builds sheet items with userId, checked state, email fallback, deduplication, and unassign", () => {
    const picked = [];
    const items = buildAssignItems(
      [
        { userId: "u-1", name: "Ravi Kumar", email: "ravi@co.in" },
        { userId: "u-2", name: null, email: "priya@co.in" },
        { userId: "u-3", name: "   ", email: null },
        { userId: "u-1", name: "Ravi Duplicate", email: "ravi@co.in" },
        { name: "No Id User", email: "noid@co.in" },
      ],
      "u-2",
      {
        unassignLabel: "Unassign",
        fallbackLabel: "Teammate",
        onSelect: (uid) => picked.push(uid),
      },
    );

    assert.equal(items.length, 4); // 3 valid unique members + Unassign
    assert.equal(items[0].label, "Ravi Kumar");
    assert.equal(items[0].checked, false);
    assert.equal(items[1].label, "priya@co.in");
    assert.equal(items[1].checked, true);
    assert.equal(items[2].label, "Teammate");
    assert.equal(items[2].checked, false);
    assert.equal(items[3].label, "Unassign");
    assert.equal(items[3].destructive, true);

    items[0].onPress();
    items[1].onPress();
    items[3].onPress();
    assert.deepEqual(picked, ["u-1", "u-2", null]);
  });

  it("never marks any member checked when lead is unassigned (assignedTo is null)", () => {
    const items = buildAssignItems(
      [
        { userId: "u-1", name: "Ravi" },
        { name: "Malformed" },
      ],
      null,
      { unassignLabel: "Unassign", onSelect: () => {} },
    );
    assert.equal(items.length, 2); // Ravi + Unassign
    assert.equal(items[0].checked, false);
  });
});
