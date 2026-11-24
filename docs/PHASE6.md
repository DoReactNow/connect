# Phase 6 — Ready for other companies: step checklist

Let an outside company sign up, invite its people and run Connect safely without help from us.

**Done when:** the first outside company completes signup → first message without help.

## Part A — Onboarding, members and security

Built 2026-11-24 on branch `worktree-agent-aadf5db98b4115df5`. Migration **0013_people_security** (one file).
Nothing is deployed. JD Fusion's existing behaviour is unchanged unless an admin switches something on.

### Decisions defaulted (Amit to confirm)

1. **Anyone signed in can create an organisation** (from "No organisation yet" or the org switcher → "Create
   organisation"); they become its owner. Limit: 5 owned organisations per person. *Amit to confirm.*
2. **Templates** (from the OrgWizard2 board): Sales, Support, Engineering, HR, General, Start empty. Every template
   gets #general; template channels are *default* channels (everyone who joins is added), projects are visible to the
   whole organisation. *Amit to confirm the contents.*
3. **Invites** last **7 days**; "Resend" gives a fresh 7 days. Inviting the same email again refreshes the pending
   invite instead of making a second one. Only owners can invite owners. *Amit to confirm.*
4. **Accepting an invite** needs no password: the invitee signs in with an email code (or Google/Microsoft) as the
   invited email, then presses Accept. A different email gets "this invite is for …". (Matches D12 — no password
   sign-up.)
5. **No shareable "join link"** (jdconnect.in/join/…) yet — only per-person invites, because a public link lets
   anyone in. Company-domain auto-join (organization_domains) still works. *Amit to confirm.*
6. **Two-step sign-in (2FA) is optional by default.** Authenticator app (TOTP) + 10 backup codes. An admin can
   require it for the organisation (they must have it on themselves first). It is asked after a **password** or
   **email code** sign-in; **Google / Microsoft** sign-ins rely on that provider's own 2-step check. "Don't ask again
   on this device" lasts 30 days. Passkeys/SMS not offered. *Amit to confirm.*
7. **Deactivate vs remove**: deactivate = can't open the organisation, gets no new leads, messages/tasks/settings
   stay, can be reactivated. Remove = membership, teams and channel memberships deleted (past messages and tasks stay);
   to come back they need a new invite. An organisation always keeps one active owner; admins can't change owners;
   nobody changes their own role/access.
8. **Roles matrix is read-only** — generated from `PERMISSIONS` in `packages/db/src/roles.ts`, which describes the
   checks already in the code. Per-org toggles would mean every check reads a table first, so it's left for later
   (plus "custom roles" and the board's "Client" role). The one org-adjustable rule today is "who can create
   channels" (Settings → Chat). *Amit to confirm.*
9. **SSO (SAML/OIDC)** — later, not in v1 (the Security board's SSO section is not built). *Amit to decide (BUILD_PLAN
   "You decide").*
10. **Audit log** keeps everything (no deletion; the board says 1 year — no clean-up job yet). Export = CSV, up to
    10,000 rows, same filters as the page; the export itself is logged.
11. **Logo** is stored in the organisation row as a small image (PNG/JPG/WebP, ≤ 200 KB) — no file storage needed.
12. **"Get the apps" step**: web + "phone app once listed" + "desktop coming soon" (no store links/QR yet; desktop is
    Part C).

### Checklist

- [x] **A.1 Data**: `members.deactivated_at/by`, `members.last_active_at`; invite fields (name, team, last sent, send
  count, accepted at/by); `two_factors` table + `users.two_factor_enabled`; `org_settings.require_2fa`; audit index.
  Core in `packages/db/src/people/` (invites, members, create org, CSV) — permission checks live there too.
- [x] **A.2 Create-organisation wizard** (`/create-organisation`, OrgWizard 1–4): your name (if missing), logo, name,
  address (slug, live "Available" check, reserved words blocked), team size, industry → template → invite (emails or
  CSV, or skip) → get the apps → "Go to Connect" opens the new #general.
- [x] **A.3 Invites**: Settings → Members → Invite people (many emails, role, optional team, typo hint
  "gmial.com → gmail.com"); pending list with Copy link / Resend / Revoke; expired shown in red. Email with an
  "Accept invite" button (dev: printed in the terminal as `INVITE LINK: …`). `/invite/<id>` page handles signed out,
  wrong email, expired, revoked, already used. Sign-in now returns to the invite (`?next=`). Accepted people join
  with the invite's role, team, the CSV name, and the default channels. `/no-organisation` lists pending invites.
- [x] **A.4 CSV import** (Members → Import CSV, also in the wizard): name, email, role, team (header names like
  "Full name", "Department" work; `,` `;` or tab). Preview shows every row with errors (bad/duplicate email, already a
  member, unknown role, owner by non-owner) and warnings (typo, already invited, unknown team). Only clean rows are
  invited; max 500 rows / 500 KB. Template download.
- [x] **A.5 Members admin** (SetMembers): search; filter by role, team, status (active / not seen 7+ days /
  deactivated); change role inline; details panel — Reset 2FA, Sign out of all devices, Deactivate/Reactivate, Remove;
  last active (updated at most every 5 min on web and phone); "N members · M active this month"; Export CSV.
  Deactivated people are left out of task and lead pickers and the leads round-robin; they see "Your access is
  switched off" and the phone API answers 403.
- [x] **A.6 Roles & permissions** (SetRoles): role cards with counts + read-only matrix (see decision 8).
- [x] **A.7 Security** (SetSecurity) — for everyone: set up / turn off 2FA, new backup codes, list of signed-in
  devices with "Sign out" each and "Sign out all other devices". Admins: "Require 2FA for everyone" (shows how many
  haven't set it up). When required, people without 2FA are sent to `/setup-2fa` until they do.
- [x] **A.8 Audit log** (Settings → Audit log): filters who / action type / last 24 h…1 year, plain-language
  actions, target, IP, time; CSV export. New audit entries: invite.created/resent/revoked, member.joined (invite),
  member.role_changed/deactivated/reactivated/removed/signed_out, members.csv_imported, security.2fa_enabled/disabled/
  reset/required/optional, security.audit_exported, auth.session_revoked/other_sessions_revoked, org.created, plus the
  previously silent org.team_deleted, org.location_deleted, access.ip_rule_toggled.
- [x] **A.9 Phone app**: sign-in handles the 2FA step (authenticator code or backup code) after password, email code
  or "forgot password". If the organisation requires 2FA and the person hasn't set it up, the phone API answers
  403 "set it up at Settings → Security on the web" (setting up 2FA is web-only for now). *Typechecked only — not
  tried on a phone.*
- [x] **A.10 Demo seed**: 2 pending invites (sneha, vikram), 1 expired (meera), a deactivated "Old Contractor",
  last-active times, a few audit entries. `--remove-demo` also removes the demo invites.

### What was tested

- `pnpm typecheck` (all 6 packages), `pnpm --filter @connect/db test` (15, incl. new `csv.test.ts`: CSV parsing,
  validation, roles matrix) and `test:db` (26, incl. new `people.test.ts`: invite role/expiry/resend/revoke/wrong
  email/duplicates, accept → role + team + name + default channels, non-admins can't invite or manage, admins can't
  touch owners, last owner protected, deactivate/reactivate/remove, create org from a template, slug rules).
- Web app on port 3106 against `connect_p6a`:
  - as **priya** (admin): Members (7 people incl. deactivated, 3 invites incl. expired), Roles, Security, Audit log,
    CSV export — all load; invited `newhire@connect.test` from the UI.
  - as **ananya** (member): Members / Roles / Audit log redirect to My profile; audit export → 403; Security shows only
    her own 2FA and devices.
  - invite flow in the browser: link while signed in as someone else → "this invite is for …" → sign out → "Continue as
    newhire" → email code → back on the invite → Accept → name → in JD Fusion.
  - wizard: newhire created "Acme Test Traders" with the Sales template → skipped invites → landed in #general.
  - 2FA: set up with an authenticator code → backup codes shown; signed out; email-code sign-in → asked for the
    authenticator code (no session until then) → signed in.
  - require 2FA (switched on in the DB for the test): ananya → `/setup-2fa`; phone API → 403 `2fa_required`.
  - deactivated "Old Contractor": web → "Your access is switched off"; phone API → 403.

### What's left / notes

- ~~QR code for 2FA set-up~~ — added 2026-11-25 (`qrcode.react`, drawn in the browser; the key is still shown).
- ~~2FA can't be set up in the phone app~~ — added 2026-11-25: You → Two-step sign-in (open in authenticator app /
  copy key, backup codes with Share). If the org requires 2FA, the phone shows a set-up screen instead of an error
  (`/api/m/security`, `apps/mobile/src/app/setup-2fa.tsx`).
- The org switcher lists organisations where you're deactivated (choosing one falls back to an active one).
- Built 2026-11-25: **bulk select** in Members (change role, add to team, deactivate / reactivate — same rules as one
  person), **Remind them** on Security (in-app + push + email to everyone active without 2FA, once per 24 h, audit
  `security.2fa_reminded`), **Session timeout** on Security (1 / 7 / 14 / 30 days unused; migration 0016
  `org_settings.session_timeout_days`, checked in `lib/session-timeout.ts` before Better Auth refreshes the session;
  Better Auth's updateAge is now 1 hour so "last used" is accurate).
- Still not built from the boards: SSO, "stay signed in on trusted devices" switch, file-download rules,
  Department / Reports-to in Members (we use Teams), custom/Client roles.
- ~~Billing not wired to "last active"~~ — it is: every visit marks the person active for the month (`member_activity`). 2026-11-25: Plan & billing lists who counts ("See who counts"), and Members → "active this month" uses the same rule.
- Merge note: migration is numbered 0013 (others use 0012 and 0014); the journal entry is `idx 13`.
- **Invite link built 2026-11-25 — this reverses default 5 above ("no shareable join link").** It is **off unless an
  owner/admin turns it on** (create-organisation step 3 "Or share a link", or Settings → Members → Invite people →
  Invite link: Copy / Reset / Turn off, optional allowed email domains). `/join/<token>`: sign in with an email code,
  join as **Member** (deactivated people stay out, the plan's people limit applies). Reset makes a new token — the old
  link stops working at once. Audit: `invite_link.enabled / reset / disabled / domains_changed`, joins are
  `member.joined` with `via: invite_link`. Joins are rate-limited (10/hour per person, 60/hour per network).
  Migration 0021 (`org_settings.invite_link_token`, `invite_link_domains`). *Amit to confirm.*
- Also 2026-11-25: chat **Pinned** conversations and Tasks ★ **favourite projects** are saved to the account
  (`user_pins`, migration 0021, RLS) instead of the browser — old browser pins move up once on first load. The phone
  Chats list shows a Pinned section; long-press a chat → Pin chat / Unpin chat. **Terms of Service** page at
  `/terms` (draft, to be reviewed; jurisdiction city to be confirmed), linked from sign-in and the legal pages.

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
- Desktop (boards DMac … DError, 2026-11-25): tray sets status (Available / Away / Do not disturb — Busy / Invisible
  not decided), switches organisation and pauses with Custom…; menu-bar red dot, grey paused count on the dock and
  taskbar; notification Reply / Mark read / Accept; Windows custom 36px title bar with search (`CONNECT_NATIVE_FRAME=1`
  = normal frame); pop-out 480×760 with Keep on top / Return; in-app update card; offline banner + Reconnecting pill
  (browser too); Share logs + status link on the error screen. Web side: `apps/web/src/components/desktop/*`.
  The offline banner says messages can't send (there's no outbox yet). Google sign-in may refuse an
  embedded window — email code / password work. Windows installer: built by GitHub (`.github/workflows/desktop.yml`,
  runs when apps/desktop changes or by hand; download from the run page, kept 30 days) — unsigned until there's a
  certificate. App icon = the phone icon (`apps/desktop/build/icon.png`).
  Linux: the same workflow builds `Connect-<version>-amd64.deb` (Ubuntu/Debian/Mint; program name `connect`).
- Signing, notarising, update hosting (needs Amit, above).
