# Phase 6 — Ready for other companies

## Part B — Integrations, billing and desktop

Built 2026-11-24 on branch `worktree-agent-afd240b543f45b76d`; **not deployed**. Migration `0014_integrations_billing`.
Screens: `SetIntegrations`, `SetBuild` (API & webhooks), `SetBilling`, desktop boards `DMac`, `DWindows`, `DTray`,
`DPopout`, `DToasts`, `DUpdate`, `DOffline`, `DError`. Developer reference: **`docs/API.md`**.

### Decisions defaulted — Amit to confirm

| # | Question | Default built | Where to change |
|---|---|---|---|
| B1 | **Prices** | Placeholders from the board: Free ₹0 (up to 10 people), Standard ₹79, Business ₹149 per active person per month + 18% GST; Enterprise "Contact sales"; yearly = pay 10 of 12 months | `packages/db/src/billing/plans.ts` (one file) |
| B2 | **What is an "active user"** | A member who **signed in** to Connect (web, phone, desktop — any visit) **or posted a message** in that calendar month, India time. Invited-but-never-came is free. Guests count (switch: `excludeRoles: ["guest"]`). | `ACTIVE_USER_RULE` in `plans.ts` |
| B3 | Billing model | Monthly **in arrears**: on the 1st (03:30 IST) a GST invoice is issued for last month's active people; the owner pays it with Razorpay Checkout (UPI / card / netbanking). UPI Autopay subscriptions later. | worker job `invoices-daily` |
| B4 | **Enforcement** | **Off** (`BILLING_ENFORCE` unset). Even when on: exempt organisations are never limited, and nothing locks anyone out — the only limit is the Free plan's 10 people, via `canAddMembers()` for the invite flow (Part A). | `.env` |
| B5 | JD Fusion | **Exempt** — never billed, never limited (migration 0014 + base seed set `org_billing.exempt = true`). | `org_billing.exempt` |
| B6 | Invoice numbers | `CN/2026-27/0001`, one series per Indian financial year (April–March, IST), shared by all customers (Connect is the seller). Prefix `BILLING_INVOICE_PREFIX` (max 4 chars, total ≤ 16 per GST rule 46). | `.env` |
| B7 | SAC code on invoices | `998314` — **placeholder, Amit's CA to confirm**. | `SAC_CODE` in `plans.ts` |
| B8 | Desktop shell | **Electron** (see below). | — |
| B9 | API keys post to | Public channels only; private channels via an admin-made incoming webhook. A key sees all tasks (like an admin). | `apps/web/src/app/api/v1/*` |
| B10 | Who sees Plan & billing | Owners and admins see it; **only the owner** changes plan, billing details or pays (board: "Owner only"). | `billing-actions.ts` |

### What was built

- [x] **B.1 Incoming webhooks** — Settings → API & webhooks: create for a channel (public or private) → secret URL
  `/api/hooks/in/<token>`; POST `{text}` or a **Slack-compatible** body (attachments, blocks, `<url|label>`,
  `payload=` form posts) → message from a **bot** (name + BOT tag, `{ }` avatar) on web and phone. @mentions and
  @here notify as usual. 30/min per webhook (Redis), *Send test message*, *Make a new URL*, *Revoke*, use count +
  last used. Audit-logged.
- [x] **B.2 API keys + REST API v1** — scoped org keys (`cnk_…`, shown once, **only a SHA-256 hash stored**, prefix
  shown, last used + IP, revoke, flagged after 90 days unused). Endpoints `GET /me`, `GET /channels`,
  `POST /messages`, `GET|POST /tasks`, `GET|POST /leads` (only when Leads is on; same intake as the websites),
  `GET /users`. 120/min per key. Every call runs inside the key's organisation with row-level security on.
  Reference: `docs/API.md`.
- [x] **B.3 Apps & integrations** — gallery per the board: Webhooks, REST API, Lead sources (installed/add);
  Integration health (healthy / failing / paused per outgoing webhook, failures in 24 h, last error).
  **Outgoing webhooks** built: events `lead.created`, `task.created`, `task.completed`, `message.posted` (one public
  channel), signed like the lead sync API, outbox in the same transaction, worker sends every 15 s with retries for
  ~2 hours, *Send test* ping, pause, recent deliveries. HTTPS only, private-network URLs refused.
  **Coming soon**: Email to channel (the lead email backup it would build on was postponed in Phase 1), Google Drive,
  GitHub, Razorpay alerts, RSS, JD CRM — each needs an outside account or app registration.
- [x] **B.4 Billing** — Settings → Plan & billing: current plan, "you pay for X of Y members", this month so far +
  18% GST, compare plans (upgrade/downgrade), yearly switch, invoices table, billing entity (legal name, GSTIN checked
  against the state, state, address, email), *Issue last month's invoice*. Banners: exempt, **"Billing not set up"**
  when Razorpay keys are missing (everything else keeps working), test mode, seller details missing.
  **Razorpay**: order per invoice → Checkout → payment signature verified → paid; webhook
  `/api/hooks/razorpay` (signature over the raw body, event id de-duplicated, amount must match) marks paid even if
  the browser closed. Live keys refused unless `RAZORPAY_ALLOW_LIVE=1`.
  **GST invoices**: invoice table with seller/buyer snapshot, CGST 9% + SGST 9% when the buyer's state = seller's
  state, otherwise IGST 18%, half-paisa rounding up per tax line, amount in words (lakh/crore), printable HTML at
  `/api/billing/invoices/<id>` (Print → Save as PDF). Seller details from `BILLING_LEGAL_NAME`, `BILLING_GSTIN`,
  `BILLING_STATE`, `BILLING_ADDRESS`.
  **Active people**: a row in `member_activity` the first time each person opens Connect in a month (web pages and
  phone/desktop API), plus message authors.
- [x] **B.5 Desktop app** — `apps/desktop` (Electron 45) wrapping `https://app.jdconnect.in` (`CONNECT_URL` /
  `--url=` to override; `pnpm --filter @connect/desktop open:local` = localhost:3000): menu-bar / tray icon with unread count and the board's menu
  (Open, Pause notifications 30 min / 1 h / until tomorrow 9 AM, Quit), dock badge (macOS), taskbar overlay dot
  (Windows, grey while paused), **native notifications** from the web app's live notifications (not while the window
  is focused or paused; click opens the right page), **one running copy**, **`connect://` links**
  (`connect://chat/<id>`, `connect://tasks?t=JD-12`, `connect://open?path=/leads` — paths on Connect only), pop-out
  window (⌘⇧O / Ctrl+Shift+O, board DPopout), close = keep running in tray, remembered window size, other sites open
  in the normal browser, offline / "couldn't reach the server" screen with auto-retry (DError/DOffline, uses
  `packages/tokens`), **auto-update** via `electron-updater` from a generic feed (placeholder
  `https://app.jdconnect.in/desktop/updates`). No camera/microphone permission (no calls).
  **Proved on this Mac**: an unsigned macOS build (`release/mac-arm64/Connect.app`) starts and loads the sign-in
  page from the local server; the offline screen retries on its own.

### Tauri or Electron — recommendation: **Electron**

| | Electron | Tauri |
|---|---|---|
| Size | ~100 MB download | ~10 MB |
| Toolchain | Node only (we have it) | Rust + per-OS webview quirks (Rust isn't on the build Mac) |
| Web engine | Same Chromium everywhere — the web app behaves exactly as in Chrome | Safari WebKit on macOS, Edge WebView2 on Windows: two engines to test |
| Tray, badge, notifications, deep links, single instance | Built in | Plugins, mostly fine |
| Auto-update | `electron-updater`, mature, supports a plain static folder | Built-in updater, needs its own signing key |
| Signing / notarising | `electron-builder` does both from env vars | Similar |

Connect is a thin shell around the website; the risk is engine differences, not download size. Electron keeps one
engine and one language. Revisit Tauri only if the installer size becomes a complaint.

**Web Push note**: browser Web Push doesn't work inside Electron (no push service). The desktop app gets
notifications over the live connection while it's running (it keeps running in the tray when the window is
closed); the phone app and browsers keep using push as before.

### How to check it (local)

```bash
cp /path/to/connect/.env .env        # then set DATABASE_URL, REDIS_URL, ports, BETTER_AUTH_URL for this copy
pnpm install && pnpm db:migrate && pnpm db:seed
pnpm dev                              # web on the WEB_PORT in .env
```

1. Sign in as `priya@connect.test` (code printed in the terminal). Settings → **API & webhooks**: a demo webhook
   "Deploy alerts (demo)" → #general (its message shows with a BOT tag in #general). *Show* the URL, then:
   `curl -X POST <url> -H 'content-type: application/json' -d '{"text":"hello"}'`.
2. *New API key* (tick `channels:read`, `messages:write`) → copy the key →
   `curl localhost:3000/api/v1/channels -H "Authorization: Bearer <key>"`.
3. Settings → **Apps & integrations**: add an outgoing webhook to a test receiver (e.g. a local `nc -l` or webhook.site
   in test), tick "Task done", finish a task, watch it arrive (worker must be running: `pnpm dev` starts it).
4. Switch to **Demo Company** (Priya is owner there) → **Plan & billing**: Business plan, invoice
   `CN/2026-27/000x` (test) → *GST invoice* opens the printable invoice. Without Razorpay keys it says
   "Billing not set up" and there's no *Pay now*.
5. Desktop: `pnpm --filter @connect/desktop open:local` (opens a window on localhost:3000; not started by `pnpm dev`).

Tests: `pnpm --filter @connect/db test` (GST maths, FY numbering, rounding, Razorpay signatures, webhook bodies,
URL rules) · `pnpm --filter @connect/db test:db` (API-key hash/revoke/org scoping, bot messages, outbox + retries +
signature, active-person counting, invoices + exempt + RLS, Razorpay webhook) · `pnpm --filter @connect/desktop test`
(deep links). All exercised with curl against the dev server (webhook shapes, 401/403/404/429, tasks, leads,
Razorpay webhook with a locally signed body).

### What needs Amit

1. **Pricing and the active-user rule** (B1, B2, B7) — edit `plans.ts` or tell me the numbers.
2. **Razorpay account** (owner of the business, KYC). Then Dashboard → *Test mode* → API keys →
   `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET`; Settings → Webhooks → URL `https://app.jdconnect.in/api/hooks/razorpay`,
   events `payment.captured` + `order.paid`, secret → `RAZORPAY_WEBHOOK_SECRET`. Add to the VPS `.env` only. Live
   keys + `RAZORPAY_ALLOW_LIVE=1` only at launch.
3. **Seller details for invoices**: legal name, GSTIN, state, registered address → `BILLING_*` in `.env`; CA to
   confirm SAC and invoice format.
4. **Desktop signing** (decision R14 — signed builds when retention justifies the cost):
   - **macOS** (Apple Developer ID, Testorithm team — the same team as the iPhone app): in the Apple Developer
     account create a **Developer ID Application** certificate (Certificates → +), export it from Keychain as a
     `.p12` with a password. Create an **App Store Connect API key** (Users and Access → Integrations → Keys, role
     Developer) for notarising. On the build Mac:
     ```bash
     export CSC_LINK=/path/DeveloperID.p12 CSC_KEY_PASSWORD='…'
     export APPLE_API_KEY=/path/AuthKey_XXXX.p8 APPLE_API_KEY_ID=XXXX APPLE_API_ISSUER=<issuer-uuid>
     # uncomment `notarize: true` in apps/desktop/electron-builder.yml, then:
     pnpm --filter @connect/desktop dist:mac      # → release/Connect-0.1.0-arm64.dmg (+ x64, + zips for updates)
     ```
   - **Windows**: either **Azure Trusted Signing** (cheapest, ~US$10/month, needs an Azure account + identity
     validation of the company) or an **OV/EV code-signing certificate** from a CA (Sectigo/DigiCert, ₹15–40k/year;
     EV removes SmartScreen warnings immediately). Then `CSC_LINK`/`CSC_KEY_PASSWORD` (or the Azure signing
     settings in `electron-builder.yml`) and `pnpm --filter @connect/desktop dist:win` on Windows (or CI).
   - Until then, unsigned builds work for testing: `pnpm --filter @connect/desktop dist:mac:unsigned` →
     `release/mac-arm64/Connect.app` (right-click → Open the first time).
5. **Update feed host**: where the installers + `latest-mac.yml` / `latest.yml` live. Default placeholder is a
   static folder `https://app.jdconnect.in/desktop/updates` on the VPS (no change to `jdconnect.in`).
6. **Email to channel** (needs an inbound mail service) and the "Coming soon" apps — pick which matter.

### Files touched outside this part's own folders

- `packages/db/src/schema/index.ts` (+2 exports), new `schema/integrations.ts`, `schema/billing.ts`; migration
  `0014_integrations_billing.sql` + `meta/0014_snapshot.json` + `_journal.json` entry (idx 14). **When merging with
  0012/0013**: keep journal order 0012 → 0013 → 0014 and make sure 0014's `when` is the largest; the 0014 snapshot's
  `prevId` will need regenerating (`pnpm db:generate` after merging prints "no changes" when it's right).
- `packages/db/src/chat/core.ts` (new `postBotMessage`; bot name in notifications; `message.posted` outbox call),
  `tasks/core.ts` (`task.created` / `task.completed` outbox calls), `leads/intake.ts` (`lead.created` outbox call).
- `packages/db/src/seed.ts` (JD Fusion exempt; calls `seedDemoIntegrations`), `seed-demo.ts` (demo webhook + bot
  message, API key, Demo Company on Business with a test invoice; `--remove-demo` removes them).
- `packages/db/package.json` (exports `./integrations`, `./billing`; new test files).
- `packages/shared/src/index.ts` (`QueueName.Integrations`).
- `apps/web/src/app/(app)/settings/layout.tsx` (+3 tabs: Apps & integrations, API & webhooks, Plan & billing).
- `apps/web/src/lib/session.ts`, `lib/access.ts` (one line each: record monthly activity).
- `apps/web/src/components/chat/message-item.tsx`, `apps/mobile/src/components/chat/message.tsx` (bot name + tag).
- `apps/web/src/components/notification-bell.tsx` (desktop badge + native notification bridge).
- `apps/worker/src/index.ts` (integrations queue: deliveries every 15 s, invoices daily).
- `pnpm-workspace.yaml` (`allowBuilds: electron`), `.env.example` (Razorpay + billing placeholders).
- Not touched: `features.ts`, root `layout.tsx`.

### Not done / later

- UPI Autopay / Razorpay Subscriptions (automatic monthly charge) — needs the live account and pricing.
- Plan limits beyond "Free = 10 people" (history days, project count) are listed but not enforced.
- Desktop: DND/status and organisation switching from the tray open the app instead of acting natively; the in-app
  "update ready" banner (DUpdate) is a tray item + native notification for now; Google sign-in may refuse an
  embedded window — email code / password work; Windows build not produced (needs Windows or CI).
- Signing, notarising, update hosting (needs Amit, above).
