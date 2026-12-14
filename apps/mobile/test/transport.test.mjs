import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { createTransport, GET_TIMEOUT_MS, HEDGE_MS, WRITE_TIMEOUT_MS } from "../src/lib/transport.ts";

const req = { url: "/x", method: "GET", headers: {} };
const post = { ...req, method: "POST" };
const tick = async (ms = 0) => { mock.timers.tick(ms); for (let i = 0; i < 20; i++) await Promise.resolve(); };
const ok = (text) => Promise.resolve({ status: 200, text });
const silent = () => new Promise(() => {}); // never answers, ignores abort
const run = (name, fn) => test(name, async () => { mock.timers.enable({ apis: ["setTimeout", "Date"] }); try { await fn(); } finally { mock.timers.reset(); } });
const outcome = (p) => { const o = {}; p.then((v) => (o.v = v), (e) => (o.e = e)); return o; };
/** `how(line)` answers for that line; `lines` lists the lines asked, in order. */
const make = (how) => { const lines = []; let told = 0; const t = createTransport((line) => { lines.push(line); return how(line); }, () => told++); return { t, lines, told: () => told }; };

run("a healthy connection is asked once", async () => {
  const { t, lines } = make((l) => ok(`l${l}`));
  const o = outcome(t.get(req));
  await tick();
  assert.equal(o.v.text, "l0");
  await tick(60_000);
  assert.deepEqual(lines, [0]);
});
run("silent line: a new one answers and is used from then on", async () => {
  const { t, lines, told } = make((l) => (l === 0 ? silent() : ok(`l${l}`)));
  const o = outcome(t.get(req));
  await tick(HEDGE_MS - 1);
  assert.equal(o.v, undefined);
  await tick(1);
  assert.equal(o.v.text, "l1");
  for (const p of [t.get(req), t.write(post)]) { const x = outcome(p); await tick(); assert.equal(x.v.text, "l1"); }
  assert.deepEqual(lines, [0, 1, 1, 1]);
  assert.equal(told(), 1);
});
run("every line so far is dead: still a brand new one each time, never an old one", async () => {
  let alive = 99;
  const { t, lines } = make((l) => (l < alive ? silent() : ok(`l${l}`)));
  outcome(t.get(req));
  await tick(HEDGE_MS); await tick(GET_TIMEOUT_MS); // line 0 and 1 both dead: gives up
  alive = 2;
  const o = outcome(t.get(req));
  await tick(HEDGE_MS);
  assert.equal(o.v.text, "l2");
  assert.deepEqual(lines, [0, 1, 0, 2]);
});
run("many late requests share one new line", async () => {
  const { t, lines } = make((l) => (l === 0 ? silent() : ok(`l${l}`)));
  const all = Array.from({ length: 12 }, () => outcome(t.get(req)));
  await tick(HEDGE_MS);
  assert.ok(all.every((o) => o.v.text === "l1"));
  assert.equal(Math.max(...lines), 1);
});
run("nothing answers: gives up, never hangs", async () => {
  const { t } = make(silent);
  const o = outcome(t.get(req));
  await tick(HEDGE_MS); await tick(GET_TIMEOUT_MS - HEDGE_MS);
  assert.ok(o.e);
});
run("no network: tries a new line at once, then fails", async () => {
  const { t, lines } = make(() => Promise.reject(new Error("no network")));
  const o = outcome(t.get(req));
  await tick();
  assert.ok(o.e);
  assert.equal(lines.length, 2);
});
run("a slow first answer still counts", async () => {
  const { t } = make((l) => (l === 0 ? new Promise((y) => setTimeout(() => y({ status: 200, text: "slow" }), 5000)) : silent()));
  const o = outcome(t.get(req));
  await tick(HEDGE_MS); await tick(2000);
  assert.equal(o.v.text, "slow");
});
run("a change is never sent twice, has a limit, and the next one uses a new line", async () => {
  const { t, lines } = make((l) => (l === 0 ? silent() : ok(`l${l}`)));
  const o = outcome(t.write(post));
  await tick(WRITE_TIMEOUT_MS);
  assert.ok(o.e);
  assert.deepEqual(lines, [0]);
  const o2 = outcome(t.write(post));
  await tick();
  assert.equal(o2.v.text, "l1");
});
run("renew (phone woke up): the very next request uses a new line", async () => {
  const { t, lines } = make((l) => (l === 0 ? silent() : ok(`l${l}`)));
  t.renew();
  const o = outcome(t.get(req));
  await tick();
  assert.equal(o.v.text, "l1");
  assert.deepEqual(lines, [1]);
});
run("cancelled by the screen: stops, doesn't ask again", async () => {
  const ctl = new AbortController();
  const { t, lines } = make(silent);
  const o = outcome(t.get(req, ctl.signal));
  ctl.abort();
  await tick(60_000);
  assert.ok(o.e);
  assert.deepEqual(lines, [0]);
});
