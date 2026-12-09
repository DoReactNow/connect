import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createErrorQueue, MAX_PER_RUN, phonePlatform, phoneRelease } from "../src/lib/error-queue.ts";

const ctx = () => ({ release: "1.1.0 (42) · built-in", platform: "iOS 18.1" });

describe("phone error reports", () => {
  it("builds release and platform text", () => {
    assert.equal(phoneRelease("1.1.0", "42", "1a2b3c4d-5555-6666"), "1.1.0 (42) · update 1a2b3c4d");
    assert.equal(phoneRelease("1.1.0", null, null), "1.1.0 · built-in");
    assert.equal(phonePlatform("ios", "18.1"), "iOS 18.1");
    assert.equal(phonePlatform("android", "15"), "Android 15");
  });

  it("sends each distinct error once, skips noise, caps per run", async () => {
    const sent = [];
    const q = createErrorQueue({ send: async (r) => (sent.push(r), true), context: ctx });
    const e = new TypeError("x is undefined");
    assert.ok(q.report(e));
    assert.equal(q.report(e), null); // the same error again
    assert.equal(q.report(new Error("Network request failed")), null); // noise
    await q.flush();
    assert.equal(sent.length, 1);
    assert.equal(sent[0].source, "phone");
    assert.equal(sent[0].message, "TypeError: x is undefined");
    assert.equal(sent[0].platform, "iOS 18.1");
    for (let i = 0; i < 40; i++) {
      q.report(new Error(`different ${"a".repeat(i)}`));
      await q.flush();
    }
    assert.equal(sent.length, MAX_PER_RUN);
  });

  it("keeps reports while offline and sends them later", async () => {
    let online = false;
    const sent = [];
    const q = createErrorQueue({ send: async (r) => (online ? (sent.push(r), true) : false), context: ctx });
    q.report(new Error("one"));
    q.report("two");
    await q.flush();
    assert.equal(q.pending(), 2);
    online = true;
    await q.flush();
    assert.deepEqual(sent.map((r) => r.message), ["one", "two"]);
    assert.equal(q.pending(), 0);
  });
});
