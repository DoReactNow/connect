import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { pickModalFocusTarget } from "../src/components/modal-focus.ts";

function makeNode(tag, opts = {}) {
  return {
    tag,
    disabled: Boolean(opts.disabled),
    focused: false,
    focus() {
      this.focused = true;
    },
    querySelector(selector) {
      const parts = selector.split(",").map((s) => s.trim());
      for (const child of opts.children ?? []) {
        for (const p of parts) {
          if (p === "input:not([disabled])" && child.tag === "input" && !child.disabled) return child;
          if (p === "textarea:not([disabled])" && child.tag === "textarea" && !child.disabled) return child;
          if (p === "select:not([disabled])" && child.tag === "select" && !child.disabled) return child;
          if (p === '[contenteditable="true"]' && child.contentEditable) return child;
          if (p === "button:not([disabled])" && child.tag === "button" && !child.disabled) return child;
          if (p === "a[href]" && child.tag === "a" && child.href) return child;
        }
        const nested = child.querySelector?.(selector);
        if (nested) return nested;
      }
      return null;
    },
  };
}

describe("modal-focus: pickModalFocusTarget", () => {
  it("focuses the body text input instead of the header close button", () => {
    const closeBtn = makeNode("button");
    const searchInput = makeNode("input");
    const body = makeNode("div", { children: [searchInput] });

    const target = pickModalFocusTarget(body, closeBtn);
    assert.equal(target, searchInput);
  });

  it("prefers an enabled form field over an earlier button inside the modal body", () => {
    const closeBtn = makeNode("button");
    const tabBtn = makeNode("button");
    const disabledInput = makeNode("input", { disabled: true });
    const textInput = makeNode("input");
    const body = makeNode("div", { children: [tabBtn, disabledInput, textInput] });

    const target = pickModalFocusTarget(body, closeBtn);
    assert.equal(target, textInput);
  });

  it("supports textarea and select inside modal body", () => {
    const closeBtn = makeNode("button");
    const textarea = makeNode("textarea");
    const body = makeNode("div", { children: [textarea] });

    assert.equal(pickModalFocusTarget(body, closeBtn), textarea);
  });

  it("falls back to a body button before falling back to the header close button", () => {
    const closeBtn = makeNode("button");
    const confirmBtn = makeNode("button");
    const body = makeNode("div", { children: [confirmBtn] });

    assert.equal(pickModalFocusTarget(body, closeBtn), confirmBtn);
  });

  it("falls back to the header close button only when body has no focusable controls", () => {
    const closeBtn = makeNode("button");
    const emptyBody = makeNode("div", { children: [] });

    assert.equal(pickModalFocusTarget(emptyBody, closeBtn), closeBtn);
    assert.equal(pickModalFocusTarget(null, closeBtn), closeBtn);
  });
});

