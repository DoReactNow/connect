/** Integrations — no database: incoming webhook bodies, key format, webhook URL rules. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanScopes, fromSlackMarkup, hashKey, newWebhookToken, parseIncoming, randomToken, retryDelayMs, validWebhookUrl, WEBHOOK_TOKEN_RE } from "../src/integrations/index";

test("incoming: Connect shape", () => {
  assert.deepEqual(parseIncoming({ text: "Deploy #482 finished ✅" }), { text: "Deploy #482 finished ✅", username: null });
  assert.deepEqual(parseIncoming({ text: "hi", username: "CI" }), { text: "hi", username: "CI" });
});

test("incoming: Slack shapes (attachments, blocks, link markup)", () => {
  const r = parseIncoming({
    text: "Build <https://ci.example.com/482|#482> passed <!here>",
    attachments: [{ title: "Commit", title_link: "https://git.example.com/c/1", text: "Fix GST line", fields: [{ title: "Branch", value: "main" }] }],
  });
  assert.ok(!("error" in r));
  if ("error" in r) return;
  assert.match(r.text, /^Build #482 \(https:\/\/ci\.example\.com\/482\) passed @here/);
  assert.match(r.text, /\*\*Commit\*\* \(https:\/\/git\.example\.com\/c\/1\)\nFix GST line\nBranch: main/);
  const b = parseIncoming({ blocks: [{ type: "section", text: { type: "mrkdwn", text: "From *blocks*" } }] });
  assert.deepEqual(b, { text: "From *blocks*", username: null });
  assert.equal(fromSlackMarkup("a &lt;b&gt; &amp; <mailto:x@y.z|Mail>"), "a <b> & Mail (x@y.z)");
});

test("incoming: refuses empty and oversized bodies", () => {
  assert.ok("error" in parseIncoming(null));
  assert.ok("error" in parseIncoming([]));
  assert.ok("error" in parseIncoming({ text: "   " }));
  assert.ok("error" in parseIncoming({ text: "x".repeat(8001) }));
});

test("tokens and key hashing", () => {
  assert.match(randomToken(40), /^[0-9A-Za-z]{40}$/);
  assert.match(newWebhookToken(), WEBHOOK_TOKEN_RE);
  assert.notEqual(newWebhookToken(), newWebhookToken());
  assert.equal(hashKey("cnk_abc"), hashKey("cnk_abc"));
  assert.equal(hashKey("cnk_abc").length, 64);
  assert.deepEqual(cleanScopes(["messages:write", "admin", "messages:write", "tasks:read"]), ["messages:write", "tasks:read"]);
});

test("outgoing webhook URLs: https only, no private network in production", () => {
  assert.equal(validWebhookUrl("https://hooks.example.com/x", true), "https://hooks.example.com/x");
  assert.equal(validWebhookUrl("http://hooks.example.com/x", true), null);
  assert.equal(validWebhookUrl("http://localhost:9999/x", true), null);
  assert.equal(validWebhookUrl("http://localhost:9999/x", false), "http://localhost:9999/x");
  assert.equal(validWebhookUrl("https://10.0.0.5/x", true), null);
  assert.equal(validWebhookUrl("https://192.168.1.1/x", true), null);
  assert.equal(validWebhookUrl("https://connect-app-db/x", true), null);
  assert.equal(validWebhookUrl("https://user:pw@example.com/", true), null);
  assert.equal(validWebhookUrl("not a url", true), null);
  assert.equal(retryDelayMs(1), 60_000);
  assert.equal(retryDelayMs(10), 64 * 60_000);
});
