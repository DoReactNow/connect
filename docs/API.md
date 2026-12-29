# Connect API v1, incoming and outgoing webhooks

For other companies' developers and for our own tools (CI, CRM, sheets, Zapier/Make). Everything here is per
organisation: a key or webhook only ever sees its own organisation's data (checked in code **and** by Postgres
row-level security). Website lead intake is a different contract — see `LEAD_SYNC_API.md`.

Base URL: `https://app.jdconnect.in` (local dev: `http://localhost:3000`).

## 1. Incoming webhooks — post into a channel

Settings → **API & webhooks** → *New incoming webhook* → pick a channel and a name. Copy the secret URL
(`/api/hooks/in/<32 characters>`). Anyone with the URL can post, so treat it like a password; **Make a new URL**
replaces it, **Revoke** turns it off.

```bash
curl -X POST https://app.jdconnect.in/api/hooks/in/<token> \
  -H "Content-Type: application/json" \
  -d '{"text":"Deploy #482 finished ✅"}'
# → {"ok":true,"messageId":"…"}
```

Body (JSON, up to 64 KB, text up to 8,000 characters):

| Field | |
|---|---|
| `text` | The message. `**bold**`, `` `code` ``, links. `<@userId>` mentions a member, `@here` / `@channel` notifies everyone in the channel. |
| `username` | Optional: bot name for this one message (default: the webhook's name). |
| `attachments`, `blocks` | **Slack-compatible**: Slack-style `attachments` (`pretext`, `title`, `title_link`, `text`, `fields`) and `blocks` (`section` text / fields) are turned into text, and Slack link markup `<https://x|label>` / `<!here>` is understood — tools that post to a Slack webhook work by changing only the URL. A form post with `payload={…}` also works. |

The message shows the webhook's name with a **BOT** tag. Limits: **30 messages a minute per webhook** (then `429`
with `Retry-After`). Errors: `400` bad body, `404` unknown/revoked webhook, `409` channel archived, `413` too large.

## 2. REST API v1

Settings → **API & webhooks** → *New API key*: name + scopes. The key (`cnk_` + 40 characters) is shown **once** —
Connect stores only its SHA-256 fingerprint. Revoke any time; keys unused for 90 days are flagged in the list.

Send it on every request: `Authorization: Bearer cnk_…`. Limits: **120 requests a minute per key**.

| Scope | Allows |
|---|---|
| `messages:write` | Post messages into public channels |
| `channels:read` | List public channels |
| `tasks:read` / `tasks:write` | List / create tasks (Tasks must be on) |
| `leads:read` / `leads:write` | List / create leads (Leads must be on for the organisation) |
| `sales:write` | Send sales from a CRM, matched to leads (Leads must be on) |
| `users:read` | List people (name, email, role) |

Every response is JSON with `"ok": true|false`. Errors: `{"ok":false,"error":"<code>","message":"<plain words>"}` —
`401 unauthorized` (missing, wrong or revoked key), `403 missing_scope`, `403 feature_off`, `400 invalid_request` /
`invalid_json`, `404`, `429 rate_limited`, `500 server_error`.

### `GET /api/v1/me` (any key)
Which organisation and scopes this key has.

### `GET /api/v1/channels` (`channels:read`)
```json
{"ok":true,"channels":[{"id":"…","name":"general","topic":"…","isDefault":true,"createdAt":"…"}]}
```

### `POST /api/v1/messages` (`messages:write`)
```bash
curl -X POST https://app.jdconnect.in/api/v1/messages -H "Authorization: Bearer $KEY" \
  -H "Content-Type: application/json" -d '{"channel":"releases","text":"Build 482 is live"}'
# → {"ok":true,"message":{"id":"…","channelId":"…","seq":12,"createdAt":"…"}}
```
`channel`: name (`releases` or `#releases`) or channel id. Public channels only (private channels: use an incoming
webhook, which an admin points at that channel). Posted as a bot named after the key.

### `GET /api/v1/tasks` (`tasks:read`)
Query: `status=todo,in_progress` (`todo|in_progress|in_review|done|blocked`), `assignee=<email or user id>`,
`includeDone=1`, `limit` (1–200, default 50). A key sees every task in its organisation, like an admin.

### `POST /api/v1/tasks` (`tasks:write`)
```json
{"title":"Check deploy #483","description":"…","assignees":["ravi@jdfusion.in"],"dueAt":"2026-12-01T18:00:00+05:30",
 "priority":"high","projectId":"<uuid>","labels":["ci"]}
```
→ `{"ok":true,"task":{"id":"…","key":"JD-25","title":"…","status":"todo","url":"/tasks?t=JD-25",…}}`. Assignees get
the usual notification; the activity shows "API · <key name>". Assignees must be members (`400` otherwise).

### `GET /api/v1/leads` (`leads:read`)
Query: `status=new,contacted` (`new|contacted|quoted|won|lost`), `since=<ISO date>`, `limit`. Test leads excluded.

### `POST /api/v1/leads` (`leads:write`)
```json
{"source":"junkyardgold.com","name":"Mike Turner","phone":"+12145550142","email":null,"kind":"quote",
 "partType":"Engine","vehicle":"2012 Ford F-150 5.0L","zip":"75201","message":"…","externalId":"crm-991"}
```
`source` = a lead source id or its domain. Goes through **the same intake as the websites**: duplicate matching,
round-robin, the 15-minute reply timer, admin alerts. `externalId` (optional) makes retries safe — the same id twice
updates the same lead.

### `POST /api/v1/sales` (`sales:write`)
```json
{"since":"2026-07-01","sales":[{"id":"2381","phones":["214-555-0142"],"email":"mike@example.com","amount":1450,
 "orderDate":"2026-12-28","enteredAt":"2026-12-28T18:20:00Z"}]}
```
The CRM's **whole** list of orders dated `since` or later; send it again every few minutes. Each order is matched to the
newest lead in the 90 days before it with the same phone, else the same email. Only matched orders are kept (order id,
amount, date); the phones and emails are not stored. An order missing from the list is removed. The lead then counts as
won on the dashboard, with its revenue, but its own status is **not** changed (a "won" is synced to the websites, and
some of them then text the customer). **Never send card details.**

### `GET /api/v1/users` (`users:read`)
`{"ok":true,"users":[{"id":"…","name":"…","email":"…","role":"member","joinedAt":"…"}]}`

## 3. Outgoing webhooks — Connect calls you

Settings → **Apps & integrations** → *Outgoing webhooks*: name, `https://` URL, events. Connect POSTs JSON when:

| Event | When | `data` |
|---|---|---|
| `lead.created` | a new (non-test) lead arrives | `lead` (id, label `LD-123`, kind, status, name, phone, email, part, vehicle, state, assignedTo, receivedAt), `source` |
| `task.created` | a task is created (app, phone, API, automation, repeat) | `task` (id, key `JD-12`, title, status, priority, dueAt, assigneeIds, projectId), `actor` |
| `task.completed` | a task moves to Done | same as above, with `completedAt` |
| `message.posted` | a new top-level message in the one public channel you picked | `channel`, `message` (id, text, createdAt), `author` |

```http
POST <your URL>
Content-Type: application/json
User-Agent: Connect-Webhooks/1.0
X-Connect-Event: task.completed
X-Connect-Event-Id: 6f1c…            ← the same id on every retry: use it to skip duplicates
X-Connect-Timestamp: 1795500000
X-Connect-Signature: sha256=<hex HMAC-SHA256(secret, "<timestamp>.<raw body>")>

{"id":"6f1c…","event":"task.completed","occurredAt":"2026-11-24T10:00:00.000Z","organizationId":"org_…","data":{…}}
```

**Check the signature** with the webhook's signing secret (`whsec_…`, *Show* in settings) exactly as for the lead
sync API — compute the HMAC over `timestamp + "." + raw body`, compare in constant time, and refuse timestamps more
than 5 minutes old. Node example:

```js
const expected = "sha256=" + crypto.createHmac("sha256", secret).update(`${ts}.${rawBody}`).digest("hex");
const ok = crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(req.headers["x-connect-signature"]));
```

Reply `2xx` within 10 seconds. Anything else is retried after ~1, 2, 4, 8, 16, 32 and 64 minutes (8 tries, about
2 hours); `4xx` other than 408/429 is not retried. *Send test* sends a signed `ping` event straight away. The
page shows each webhook's health (last success, failures in 24 h) and recent deliveries. Events are written in the
same database transaction as the change (outbox), so an event is never sent for a change that didn't happen.

URL rules: `https://` only; no private-network addresses (10.x, 192.168.x, localhost, bare host names).

## Versioning

`/api/v1` only gets additions (new fields, endpoints, events). Anything that would break an integration goes in
`/api/v2`, with v1 kept running for at least 6 months.
