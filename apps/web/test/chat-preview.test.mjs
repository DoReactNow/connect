import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatLastMessagePreview } from "@connect/shared/preview";

describe("shared formatLastMessagePreview", () => {
  const resolveMention = (id) => (id === "u1" ? "Ravi Kumar" : id);

  it("formats image, multiple images, voice note, single file, and multi-file attachment-only messages", () => {
    assert.equal(
      formatLastMessagePreview({ body: "", attachments: [{ name: "Dazai_1.jpg", mime: "image/jpeg" }] }),
      "📷 Photo",
    );
    assert.equal(
      formatLastMessagePreview({
        body: "",
        attachments: [
          { name: "a.jpg", mime: "image/jpeg" },
          { name: "b.png", mime: "image/png" },
        ],
      }),
      "📷 2 photos",
    );
    assert.equal(
      formatLastMessagePreview({ body: "", attachments: [{ name: "Voice message.m4a", mime: "audio/mp4" }] }),
      "🎤 Voice message",
    );
    assert.equal(
      formatLastMessagePreview({ body: "", attachments: [{ name: "invoice.pdf", mime: "application/pdf" }] }),
      "📎 invoice.pdf",
    );
    assert.equal(
      formatLastMessagePreview({
        body: "",
        attachments: [
          { name: "a.jpg", mime: "image/jpeg" },
          { name: "invoice.pdf", mime: "application/pdf" },
        ],
      }),
      "📎 2 files",
    );
  });

  it("prefers caption text when a message includes both text and attachments, and cleans markdown/mentions/code/GIFs", () => {
    assert.equal(
      formatLastMessagePreview({
        body: "Please check *this* <@u1>",
        attachments: [{ name: "Dazai_1.jpg", mime: "image/jpeg" }],
        resolveMention,
      }),
      "Please check this @Ravi Kumar",
    );
    assert.equal(
      formatLastMessagePreview({
        body: "Hello <!team:11111111-1111-1111-1111-111111111111|Night sales> ```\nconst x = 1\n```",
        attachments: [],
      }),
      "Hello @Night sales [code]",
    );
    assert.equal(
      formatLastMessagePreview({
        body: "https://media.giphy.com/media/abc123/giphy.gif",
        attachments: [],
      }),
      "GIF",
    );
  });

  it("formats task cards, poll cards, forwarded messages, and empty/whitespace fallbacks", () => {
    assert.equal(
      formatLastMessagePreview({
        body: "",
        kind: "card",
        data: { type: "task", key: "JD-42", title: "Call customer back" },
      }),
      "JD-42 · Call customer back",
    );
    assert.equal(
      formatLastMessagePreview({
        body: "",
        kind: "card",
        data: { type: "task", key: "JD-42" },
        labels: { taskCard: "Task card" },
      }),
      "Task card",
    );
    assert.equal(
      formatLastMessagePreview({
        body: "",
        kind: "card",
        data: { type: "poll", poll: { question: "Lunch?" } },
      }),
      "📊 Lunch?",
    );
    assert.equal(
      formatLastMessagePreview({
        body: "",
        kind: "text",
        data: { forwarded: { text: "Original text" } },
      }),
      "↪ Original text",
    );
    assert.equal(
      formatLastMessagePreview({
        body: "   \n ",
        attachments: [],
        labels: { empty: "No messages yet" },
      }),
      "No messages yet",
    );
    assert.equal(formatLastMessagePreview({ body: null, attachments: null }), "");
  });
});

