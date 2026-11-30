import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fabBottomOffset, fabListClearance } from "../src/lib/fab-layout.ts";

describe("fab-layout", () => {
  it("places tab FAB 16dp above bottom on Android (where NativeTabs reserves tab bar space)", () => {
    assert.equal(fabBottomOffset("android"), 16);
    assert.equal(fabListClearance("android"), 16 + 56 + 32);
  });

  it("keeps 104pt clearance on iOS (where NativeTabs overlays the screen)", () => {
    assert.equal(fabBottomOffset("ios"), 104);
    assert.equal(fabListClearance("ios"), 104 + 56 + 32);
  });

  it("respects explicit bottom override (e.g. non-tab stack screens like browse-channels)", () => {
    assert.equal(fabBottomOffset("android", 32), 32);
    assert.equal(fabBottomOffset("ios", 32), 32);
    assert.equal(fabListClearance("android", 32), 32 + 56 + 32);
  });
});

