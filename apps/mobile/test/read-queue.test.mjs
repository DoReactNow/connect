import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createReadQueue } from "../src/lib/read-queue.ts";

const T = Date.parse("2026-12-14T10:00:00Z");
const item = (id, mins, read = false) => ({ id, read, at: new Date(T - mins * 60000).toISOString() });
class Offline extends Error {}
function server(items) {
  const s = { items, down: 0, refuse: false, calls: [], done: [], timers: [] };
  const net = () => {
    if (s.refuse) throw new Error("no access");
    if (s.down > 0) { s.down--; throw new Offline("offline"); }
  };
  s.q = createReadQueue({
    list: async () => { net(); return s.items.map((x) => ({ ...x })); },
    markRead: async (ids) => { net(); s.calls.push(ids); s.items.forEach((x) => { if (ids.includes(x.id)) x.read = true; }); },
    retryable: (e) => e instanceof Offline,
    onDone: (ids) => s.done.push(ids),
    later: (fn, ms) => s.timers.push({ fn, ms }),
  });
  s.tick = async () => { const t = s.timers.shift(); t.fn(); await new Promise((r) => setTimeout(r, 5)); return t.ms; };
  return s;
}

describe("mark as read queue", () => {
  test("mark all: everything up to the tap is read, newer items stay unread", async () => {
    const s = server([item("new", -1), item("a", 5), item("b", 9)]);
    await s.q.readAll(T);
    assert.deepEqual(s.items.map((x) => x.read), [false, true, true]);
    assert.equal(s.q.allPending(), false);
  });
  test("no connection: never throws, shows as read, retries with growing pauses until it gets through", async () => {
    const s = server([item("a", 5)]);
    s.down = 3;
    await s.q.readAll(T);
    assert.equal(s.q.isPending(s.items[0]), true);
    assert.equal(s.items[0].read, false);
    assert.equal(await s.tick(), 3000);
    assert.equal(await s.tick(), 6000);
    assert.equal(await s.tick(), 12000);
    assert.equal(s.items[0].read, true);
    assert.equal(s.q.isPending(s.items[0]), false);
    assert.equal(s.timers.length, 0);
  });
  test("connection back: flush() sends at once, and the waiting timer does nothing more", async () => {
    const s = server([item("a", 5)]);
    s.down = 1;
    await s.q.read("a");
    await s.q.flush();
    assert.equal(s.items[0].read, true);
    await s.tick();
    assert.equal(s.calls.length, 1);
  });
  test("the server refuses: forgotten, no retry", async () => {
    const s = server([item("a", 5)]);
    s.refuse = true;
    await s.q.read("a");
    assert.equal(s.q.isPending(s.items[0]), false);
    assert.equal(s.timers.length, 0);
    assert.equal(s.done.length, 1);
  });
  test("another organisation or sign-out: what was waiting is dropped", async () => {
    const s = server([item("a", 5)]);
    s.down = 1;
    await s.q.readAll(T);
    s.q.clear();
    await s.tick();
    assert.equal(s.calls.length, 0);
  });
});
