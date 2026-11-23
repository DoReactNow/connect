# Risks & decisions log

| # | Area | Severity | Status | Risk | Decision |
|---|---|---|---|---|---|
| R01 | Scope | High | Decided | Chat, tasks and admin console together is too much to ship at once. | Build everything, in phases. Next: agree the phase order. |
| R02 | Push reliability (Android, India) | High | Accepted | OEM battery savers (Xiaomi, Oppo, Vivo) stop delivery even when notifications are switched on. | Accepted for office use. Keep the one-time “Allow background activity” step and Notification health — cheap, and they make the fix self-serve. |
| R03 | WhatsApp / SMS escalation | High | Removed | DLT registration, Meta templates and per-message cost. | Removed from the design. OTP and sign-in codes go by email only. |
| R04 | Website connector | High | Decided | Scraping arbitrary sites is brittle and stores third-party passwords. | Replaced by Lead sources (designed): form webhook + email backup from your 3 sites, round-robin to on-shift sales, 15-min first-reply limit, two-way sync with site dashboards for now. Built generic, switched on for your org only. |
| R05 | Imports from Zoho Cliq / Slack | Unknown | Removed | Cliq export depth was unverified. | Removed. Start fresh; seed data for testing before going public. CSV upload of users stays. |
| R06 | Placeholders | Low | Accepted | Prices, logo mark and indigo are design-only. Org is JD Fusion; product name is Connect. | Accepted as placeholders; not product decisions. |
| R07 | Notification health accuracy (iOS) | Medium | Open | APNs gives no delivery receipt; “delivered” needs a device-side ack. | Show “last confirmed”, label iOS as estimated until a notification service extension ships. |
| R08 | AI summaries | Medium | Open | One wrong summary kills trust; buyers ask where data is processed (DPDP Act 2023). | Admin toggle per org, source links, off for DMs by default. |
| R09 | Manager dashboard visibility | Medium | Open | “Overdue by person” can read as surveillance and invites gaming. | Managers see only direct reports; team trends by default. |
| R10 | Natural-language quick add | Medium | Open | “Fri 5pm”, “05/06”, IST vs US time zones are ambiguous. | Always show parsed chips before saving; store UTC + creator TZ. |
| R11 | Active-user billing | Medium | Open | Needs a precise “active” definition; variable seats don’t fit fixed subscriptions. | Define active; invoice-based billing; capture GSTIN. |
| R12 | Guest vs Client roles | Medium | Open | Two external roles multiply permission edge cases. | One “Guest” role for v1 with per-channel / per-project sharing. |
| R13 | Indian languages | Low | Open | Plus Jakarta Sans has no Devanagari / Tamil glyphs. | Add Noto Sans Devanagari / Tamil to the font stack. |
| R14 | Desktop distribution | Medium | Open | Unsigned apps trigger Gatekeeper / SmartScreen warnings. | Web + PWA first; signed desktop builds when retention justifies cost. |
| R15 | No calls | Low | Open | Buyers comparing with Cliq/Slack may expect calls. | Position as async-first; add a Meet / Zoom link integration. |
| D01 | Hosting / domains | High | Decided | Zulip is live on jdconnect.in (and www); api and hrm are used by other services. Touching them would break the team's current chat. | Connect uses **only app.jdconnect.in** until it is fully built and tested. Everything Connect runs on the VPS is prefixed `connect-app` (folder `/opt/connect-app`). The Zulip cutover is planned separately, with Amit's go-ahead (DEPLOY.md → Cutover). |
| D02 | HRM ↔ chat | Medium | Open | The HRM backend (api.jdconnect.in, repo KashishKami/jd_connect_v2) creates Zulip users and posts attendance to Zulip. Retiring Zulip would silently break that. | Before the cutover, move those calls to Connect's API/webhooks. Later option: use HRM as the employee directory for JD Fusion (staff list, departments, shifts). |
| D03 | Lead assignment | Medium | Decided | Auto round-robin could send leads to the wrong person before rotations are set up. | New leads arrive Unassigned; admins assign them. Round-robin is an off-by-default setting per source. Shift 8 PM–6 AM IST Mon–Sat. |
| D04 | Reply limit handling | Medium | Decided | One fixed rule (reassign at 15 min) won't fit every night. | Settings → Leads: limit (default 15 min), action on miss (alert / reassign / repeat), who is alerted. First reply = staff text or logged call. Timed: quote, order request, checkout. |
| D05 | Card data on the sites | High | Open (Amit, later) | Checkout emails carry full card numbers + CVV; TF and UET store them. | Not in Phase 1. Connect never ingests card fields. |
