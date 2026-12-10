import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  clampContextMenuPosition,
  quotePreviewForWeb,
  shouldOpenMenuUpward,
  toolbarHorizontalClass,
  toolbarPlacement,
  toolbarTopClass,
} from "../src/components/chat/message-actions-helper.ts";

describe("web message-actions-helper", () => {
  it("places toolbar directly beside incoming (right of bubble) and own (left of bubble) messages when room exists, and falls back neatly on narrow/wide bubbles", () => {
    // Incoming message on left with plenty of space to its right
    assert.deepEqual(toolbarPlacement({ mine: false, besideFits: true, nearTop: false }), {
      positionClass: "left-full top-0 ml-2",
      menuAlignClass: "left-0",
    });
    // Own message on right with plenty of space to its left
    assert.deepEqual(toolbarPlacement({ mine: true, besideFits: true, nearTop: false }), {
      positionClass: "right-full top-0 mr-2",
      menuAlignClass: "right-0",
    });
    // Fallback when bubble fills width (e.g. narrow Thread panel): inside top-right without clipping
    assert.deepEqual(toolbarPlacement({ mine: false, besideFits: false, nearTop: true }), {
      positionClass: "right-2 top-1",
      menuAlignClass: "right-0",
    });
    assert.deepEqual(toolbarPlacement({ mine: true, besideFits: false, nearTop: false }), {
      positionClass: "right-2 -top-[18px]",
      menuAlignClass: "right-0",
    });
  });

  it("anchors fallback toolbar on the right and flips near top of scroll container", () => {
    assert.equal(toolbarHorizontalClass(true), "right-3");
    assert.equal(toolbarHorizontalClass(false), "right-3");
    assert.equal(toolbarTopClass(true), "top-1");
    assert.equal(toolbarTopClass(false), "-top-[18px]");
  });

  it("clamps right-click context menu within viewport bounds including tall menus and short viewports", () => {
    assert.deepEqual(clampContextMenuPosition(100, 200, 1200, 800, 230, 320), { left: 100, top: 200 });
    assert.deepEqual(clampContextMenuPosition(1150, 750, 1200, 800, 230, 320), { left: 958, top: 468 });
    // Tall menu (e.g. ~540px with reactions + Translate + Edit + Delete) near bottom edge
    assert.deepEqual(clampContextMenuPosition(500, 700, 1200, 800, 240, 540), { left: 500, top: 248 });
    // Menu taller than viewport clamps to top margin (12) so max-height scroll stays fully visible
    assert.deepEqual(clampContextMenuPosition(100, 450, 1200, 500, 240, 540), { left: 100, top: 12 });
    assert.deepEqual(clampContextMenuPosition(-10, -5, 1200, 800, 230, 320), { left: 12, top: 12 });
    // Accounts for body CSS zoom (e.g. Text size = Large -> 1.12) so rendered box stays inside viewport
    const zoomed = clampContextMenuPosition(1300, 720, 1366, 768, 240 * 1.12, 500 * 1.12, 12, 1.12);
    assert.ok(zoomed.left * 1.12 + 240 * 1.12 <= 1366 - 12 + 1e-6);
    assert.ok(zoomed.top * 1.12 + 500 * 1.12 <= 768 - 12 + 1e-6);
  });

  it("opens dropdown menu upward whenever space below cannot fit menu height and space above is larger", () => {
    assert.equal(shouldOpenMenuUpward(300, 450, 480), true);
    assert.equal(shouldOpenMenuUpward(500, 200, 480), false);
    assert.equal(shouldOpenMenuUpward(220, 150, 480), false);
  });

  it("formats quote preview for text, attachment-only, task card, and poll card messages", () => {
    const names = new Map([["u1", "Ravi"]]);
    assert.equal(quotePreviewForWeb({ kind: "text", body: "Hello <@u1>", attachments: [], data: null }, names), "Hello @Ravi");
    assert.equal(quotePreviewForWeb({ kind: "text", body: "", attachments: [{ name: "a.png" }, { name: "b.pdf" }], data: null }, names), "📎 a.png, b.pdf");
    assert.equal(quotePreviewForWeb({ kind: "card", body: "", attachments: [], data: { type: "task", key: "JD-9", title: "Ship fix" } }, names), "JD-9 · Ship fix");
    assert.equal(quotePreviewForWeb({ kind: "card", body: "", attachments: [], data: { type: "poll", question: "Lunch?" } }, names), "Lunch?");
  });
});

