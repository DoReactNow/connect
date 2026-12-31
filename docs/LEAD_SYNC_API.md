# Lead sync contract — websites ⇄ Connect (v1)

Used by junkyardgold.com, tagorefusion.com, usedenginetransmission.com and junkyardusedparts.com. Each site keeps its own lead
database and admin; Connect receives every lead, and the two stay in sync. **Connect wins on conflict.**

## Settings on each site (env vars)

| Variable | Example | Notes |
|---|---|---|
| `CONNECT_LEAD_WEBHOOK_URL` | `https://app.jdconnect.in/api/hooks/leads/src_junkyardgold` | One URL per site. Empty = integration off (site works exactly as today). |
| `CONNECT_LEAD_SECRET` | 64 hex chars | Shared secret for this site only. Same value is stored in Connect for that source. |

Source ids: `src_junkyardgold`, `src_tagorefusion`, `src_usedenginetransmission`, `src_junkyardusedparts` (added 2026-12-11).

## Signing (both directions)

Every request carries:

- `X-Connect-Timestamp`: Unix time in seconds.
- `X-Connect-Event-Id`: unique id of this event (uuid). Retries reuse the same id.
- `X-Connect-Signature`: `sha256=` + lower-case hex of `HMAC_SHA256(secret, "<timestamp>.<raw request body>")`.

The receiver rejects a request with **401** if the signature is wrong or the timestamp is more than 5 minutes away
from its own clock. Compare signatures in constant time.

## 1. Site → Connect: `POST {CONNECT_LEAD_WEBHOOK_URL}`

```json
{
  "event": "lead.created",
  "occurredAt": "2026-11-24T15:01:00.000Z",
  "lead": {
    "id": "clx9…",                 // the site's own lead id (string; integers sent as strings) — REQUIRED
    "ref": "JG-4K2P9Q",            // display label, may be null
    "kind": "quote",               // see kinds below — REQUIRED
    "status": "new",               // new | contacted | quoted | won | lost
    "name": "Sarah Collins",
    "phone": "+16145550123",       // E.164 when the site has it
    "email": "sarah@example.com",
    "partType": "Transmission",
    "vehicle": "2015 Honda Accord 2.4L",
    "vin": null,
    "zip": "43215",
    "state": "OH",                 // if known
    "city": "Columbus",            // if known
    "message": "Car is at a shop, can they install?",   // the customer's own note only
    "assignedTo": null,            // staff name on the site, if any
    "followUpAt": null,
    "productUrl": "https://junkyardgold.com/parts/2015-honda-accord-trans",
    "adminUrl": "https://junkyardgold.com/admin/leads/clx9…",
    "createdAt": "2026-11-24T15:01:00.000Z"
  }
}
```

Events:

| `event` | When | Extra fields |
|---|---|---|
| `lead.created` | a new lead row is created (every form, checkout, draft, inbound text that creates a lead) | — |
| `lead.updated` | the **site** changed status, assignee or follow-up (site staff, Stripe "won", automatic rules) | — (send the full current `lead`) |
| `lead.replied` | a **staff** member replied for the first time or again: a staff SMS sent from the site, or "logged call" | `"reply": { "at": ISO, "by": "Ravi", "channel": "sms" \| "call" }` |
| `lead.message` | the **customer** sent a text (not STOP, START or HELP) | `"message": { "id": "…", "at": ISO, "pictures"?: 2 }` (never the text itself; see `docs/AI_TEXTS.md`) |
| `lead.deleted` | the site deleted the lead row (e.g. abandoned-checkout draft removed after an order) | only `lead.id` is required |

A lead deleted in Connect (owners and admins: lead → … → Delete lead) stays deleted: later events for it are answered `200` and
ignored, and nothing is sent to the site. The one exception is a `lead.message` newer than the deletion, which brings it back.

Do **not** send `lead.replied` for automatic texts, follow-up sequences or AI auto-replies.

`kind` values: `quote`, `order_request`, `checkout`, `abandoned_checkout`, `price_text`, `inbound_text`, `other`.

**Never send card data.** No card number, CVV, expiry or billing card fields, in any field including `message`.

Responses from Connect: `200 {"ok":true,"leadId":"…"}` · `401` bad signature/time · `404` unknown source ·
`422` invalid body (don't retry) · `5xx`/`429` retry.

**Delivery:** the site writes each event to a small outbox table first, then sends it. On network error, `5xx`
or `429` it retries with back-off (e.g. 1, 2, 5, 10, 30 min, then hourly) for **24 hours**, then gives up and
logs an error. Events for the same lead are sent in order. A failed Connect call must never break or slow down the
customer's form submission (send after the response, or in the site's background loop).

## 2. Connect → site: `POST https://<site>/api/connect/sync`

```json
{
  "event": "lead.sync",
  "occurredAt": "2026-11-24T15:20:00.000Z",
  "lead": {
    "id": "clx9…",               // the site's own lead id
    "status": "quoted",
    "assignedTo": "Ravi Kumar",   // display name, or null = unassigned
    "followUpAt": "2026-11-25T14:30:00.000Z",
    "connectUrl": "https://app.jdconnect.in/leads?id=…"
  },
  "notes": [
    { "id": "8b0e…", "text": "Sent quote by email", "by": "Ravi Kumar", "at": "2026-11-24T15:19:00.000Z" }
  ]
}
```

The site, after checking the signature:

1. Finds the lead by `lead.id` → `404` if missing.
2. Sets `status`, `assignedTo`, `followUpAt` (Connect wins). Status changes run the site's normal side effects
   (e.g. `won`/`lost` stops the follow-up texts).
3. Appends each note to the lead's activity (staff note), once: skip a note whose `[connect:<id>]` marker is already
   stored.
4. Does **not** send `lead.updated` back to Connect for changes made by this sync (no loops).
5. Replies `200 {"ok":true}`.

Connect retries `5xx`/network errors for 24 hours.
