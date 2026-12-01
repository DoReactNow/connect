import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  canQuoteMobileMessage,
  messageLinkUrl,
  mobileQuotePreview,
} from "../src/lib/message-menu-helper.ts";

describe("mobile message-menu-helper", () => {
  it("allows quoting text, attachment-only, and card messages, but never deleted or system messages", () => {
    assert.equal(canQuoteMobileMessage({ kind: "text", body: "hi", deletedAt: null, attachments: [] }), true);
    assert.equal(canQuoteMobileMessage({ kind: "text", body: "", deletedAt: null, attachments: [{ name: "pic.jpg" }] }), true);
    assert.equal(canQuoteMobileMessage({ kind: "card", body: "", deletedAt: null, attachments: [] }), true);
    assert.equal(canQuoteMobileMessage({ kind: "text", body: "hi", deletedAt: "2026-12-01T00:00:00Z", attachments: [] }), false);
    assert.equal(canQuoteMobileMessage({ kind: "system", body: "joined", deletedAt: null, attachments: [] }), false);
  });

  it("builds human-friendly quote previews for text, attachments, GIF, and cards", () => {
    const name = (id) => (id === "u1" ? "Ravi" : "Someone");
    assert.equal(mobileQuotePreview({ kind: "text", body: "Hi <@u1>", attachments: [], data: null }, name), "Hi @Ravi");
    assert.equal(mobileQuotePreview({ kind: "text", body: "", attachments: [{ name: "quote.pdf" }], data: null }, name), "📎 quote.pdf");
    assert.equal(mobileQuotePreview({ kind: "text", body: "https://media.giphy.com/media/abc123/giphy.gif", attachments: [], data: null }, name), "GIF");
    assert.equal(mobileQuotePreview({ kind: "card", body: "", attachments: [], data: { type: "task", key: "JD-5", title: "Follow up" } }, name), "JD-5 · Follow up");
    assert.equal(mobileQuotePreview({ kind: "card", body: "", attachments: [], data: { type: "poll", question: "Shift timing?" } }, name), "Shift timing?");
  });

  it("builds shareable message deep link URL", () => {
    assert.equal(messageLinkUrl("https://app.jdconnect.in", "conv-1", "msg-9"), "https://app.jdconnect.in/chat/conv-1?m=msg-9");
  });
});

