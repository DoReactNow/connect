# Connect — build plan
Built for **JD Fusion** (customer #1) by Amit Srivastav. App name: **Connect** (jdconnect.in).
Durations are rough estimates for one person building with AI. Each phase ends with its *Done when* test; the next phase starts only after confirmation.
Principles: JD Fusion is customer #1 · multi-tenant from day one · org-only features sit behind per-org switches · one phase at a time.

## Phase 0 — Foundations (2–3 weeks)
- Org (tenant) model, every table scoped by organisation from day one
- Sign-in: email code, Google, Microsoft
- Roles: Owner, Admin, Manager, Member, Guest
- Per-org feature switches (Leads on for JD Fusion only)
- Web push + in-app notifications
- Design tokens → Tailwind; light/dark; comfortable/compact
- Deploy on your Hostinger VPS (Docker + Traefik), backups, error logging
- Seed data: JD Fusion org, test staff, sample leads

**Screens:** Sign in · Verify code · Foundations · Components  
**Done when:** You and 2 teammates sign in to the JD Fusion org on web; a test notification arrives on desktop.  
**You decide:** Stack confirmation (frontend, database, realtime) · domain for staff emails

## Phase 1 — Leads (JD Fusion only) (3–4 weeks)
- Form webhook per site + email-backup intake, duplicate matching
- Round-robin to selected people, skipping Away/DND
- 15-min first-reply limit → reassign + alert admin
- Leads inbox, lead detail, status + notes, follow-up reminders
- Lead dashboard: by site, by salesperson, past-limit list, source health
- Two-way sync with Junkyard Gold, Tagore Fusion, Used Engine Transmission dashboards (Connect wins on conflict)

**Screens:** Leads inbox · Lead sources · Lead dashboard  
**Done when:** Two weeks with zero manual lead assignment and no lead unanswered past the limit.  
**You decide:** Shift hours · who is in each site’s rotation · access to the 3 site folders

## Phase 2 — Core chat (4–6 weeks)
- Channels, DMs, groups; threads; mentions; reactions; edits
- File and image upload with previews; link previews
- Presence + status menu; typing; read ticks on latest message
- Basic search (messages, people, channels) and ⌘K palette
- Notification settings + Do-not-disturb schedule
- Desktop via installable web app (PWA) first

**Screens:** Main chat · Thread · Search · Notifications  
**Done when:** JD Fusion runs one full week on Connect instead of Zoho Cliq.  
**You decide:** Message history limits · file size limits · storage location

## Phase 3 — Tasks (4–5 weeks)
- Tasks + projects; My Tasks; quick add with @ # and dates
- List, Board and Calendar views
- Task card in chat; create task from message; channel Tasks tab
- Task drawer: checklist, subtasks, comments, attachments, recurrence
- Review + send-back flow

**Screens:** My Tasks · Board · List · Calendar · Drawer · Create from message  
**Done when:** Leads follow-ups and daily ops tracked as tasks for 2 weeks.  
**You decide:** Who can assign to whom (anyone vs direct reports)

## Phase 4 — Mobile apps (5–6 weeks)
- Android first, then iOS
- Chats, conversation, threads, long-press menu, attachments
- Leads: new-lead push with Open / Call, lead detail and update
- My Tasks with swipe, task detail, quick add
- Notification health + background-activity setup step

**Screens:** Mobile boards · New lead push · Lead detail  
**Done when:** Sales staff can answer a lead from their phone within the time limit.  
**You decide:** Android-only at first, or both stores together

## Phase 5 — Home, Activity, dashboards (3–4 weeks)
- Home smart inbox: Needs you, due today, threads you follow
- Activity feed with filters
- Full search results page with filters
- Manager dashboard (direct reports only)
- Optional: AI catch-up summaries behind an admin switch

**Screens:** Home · Activity · Search results · Manager dashboard  
**Done when:** Managers stop asking for status in chat; they read the dashboard.  
**You decide:** AI summaries on or off · dashboard visibility rules

## Phase 6 — Ready for other companies (5–7 weeks)
- Create-organisation wizard, templates, invites, CSV users
- Members admin, roles matrix, 2FA, sessions, audit log
- Integrations: incoming webhooks, API keys, a few apps
- Billing: plans, Razorpay, GST invoices, active-user counting
- Signed desktop apps (macOS, Windows), tray, native notifications, auto-update
- Public beta with seed-data testing first

**Screens:** Onboarding · Settings & admin · Billing · Desktop boards  
**Done when:** First outside company completes signup to first message without help.  
**You decide:** Pricing · what “active user” means · SSO in v1 or later
