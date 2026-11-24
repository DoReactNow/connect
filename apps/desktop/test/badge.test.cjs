// pnpm --filter @connect/desktop test
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { badgeText, blank, drawCountBadge, drawDot, recolor, RED, GREY } = require("../dist/badge.js");
const { notificationButtons, chatTarget, taskKey } = require("../dist/actions.js");

const px = (b, x, y) => Array.from(b.data.subarray((y * b.width + x) * 4, (y * b.width + x) * 4 + 4)); // B G R A

test("badge text: nothing, 1–9, 9+", () => {
  assert.equal(badgeText(0), "");
  assert.equal(badgeText(-2), "");
  assert.equal(badgeText(1), "1");
  assert.equal(badgeText(9), "9");
  assert.equal(badgeText(10), "9+");
});

test("count badge: red pill top-right with white digits, grey while paused", () => {
  const b = blank(32, 32);
  drawCountBadge(b, "7", RED);
  assert.deepEqual(px(b, 31 - 2, 10), [RED[2], RED[1], RED[0], 255]); // inside the pill, outside the digit
  assert.equal(px(b, 0, 31)[3], 0); // bottom-left stays transparent
  const hasWhite = [...Array(32 * 32).keys()].some((i) => b.data[i * 4] === 255 && b.data[i * 4 + 1] === 255 && b.data[i * 4 + 2] === 255);
  assert.ok(hasWhite, "digits are drawn");
  const g = blank(32, 32);
  drawCountBadge(g, "9+", GREY);
  assert.deepEqual(px(g, 31 - 1, 10).slice(0, 3), [GREY[2], GREY[1], GREY[0]]);
  const none = blank(8, 8);
  drawCountBadge(none, "", RED);
  assert.ok(none.data.every((v) => v === 0));
});

test("menu-bar glyph: recolour keeps the shape, dot sits top-right with a clear ring", () => {
  const b = blank(32, 32);
  b.data.fill(255); // solid white square, fully opaque
  recolor(b, [0, 0, 0]);
  assert.deepEqual(px(b, 4, 28), [0, 0, 0, 255]);
  drawDot(b, RED);
  assert.deepEqual(px(b, 31 - 7, 7), [RED[2], RED[1], RED[0], 255]); // dot centre
  assert.equal(px(b, 31 - 7, 15)[3], 0); // ring just below the dot is cleared
});

test("notification buttons per kind (board DToasts)", () => {
  assert.deepEqual(notificationButtons("chat.mention", "win32"), { actions: [{ id: "open", text: "Open" }, { id: "mark-read", text: "Mark read" }], reply: true });
  assert.deepEqual(notificationButtons("chat.mention", "darwin"), { actions: [{ id: "mark-read", text: "Mark read" }], reply: true });
  assert.deepEqual(notificationButtons("chat.dm", "win32").actions.map((a) => a.id), ["mark-read"]);
  assert.deepEqual(notificationButtons("task.assigned", "darwin"), { actions: [{ id: "accept", text: "Accept" }, { id: "open", text: "Open" }], reply: false });
  assert.deepEqual(notificationButtons("task.overdue", "win32"), { actions: [], reply: false });
  assert.deepEqual(notificationButtons("system.digest", "darwin"), { actions: [], reply: false });
});

test("notification links → conversation / task", () => {
  const c = "4744e000-7ec9-4347-b191-4aa327df1d78";
  const m = "5744e000-7ec9-4347-b191-4aa327df1d78";
  assert.deepEqual(chatTarget(`/chat/${c}?m=${m}`), { conversationId: c, messageId: m });
  assert.deepEqual(chatTarget(`/chat/${c}`), { conversationId: c, messageId: null });
  assert.equal(chatTarget("/chat/browse"), null);
  assert.equal(chatTarget(null), null);
  assert.equal(taskKey("/tasks?t=JD-12"), "JD-12");
  assert.equal(taskKey("/tasks?t=JD-12&x=1"), null);
  assert.equal(taskKey("/leads"), null);
});
