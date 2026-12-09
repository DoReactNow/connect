import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { trapTab } from "../src/components/modal-focus.ts";

describe("modal trapTab", () => {
  const a = { n: "a" }, b = { n: "b" }, c = { n: "c" };
  it("wraps from the last to the first and back", () => {
    assert.equal(trapTab([a, b, c], c, false), a);
    assert.equal(trapTab([a, b, c], a, true), c);
  });
  it("lets the browser move between inner elements", () => {
    assert.equal(trapTab([a, b, c], a, false), null);
    assert.equal(trapTab([a, b, c], c, true), null);
  });
  it("pulls focus from outside into the modal", () => {
    assert.equal(trapTab([a, b, c], { n: "outside" }, false), a);
    assert.equal(trapTab([a, b, c], null, true), c);
    assert.equal(trapTab([], a, false), null);
  });
});
