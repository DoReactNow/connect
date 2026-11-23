# Phase 1 — Leads (JD Fusion only): step checklist

One step at a time; each step is confirmed before the next. The Leads module is switched on for JD Fusion only.

**Done when:** two weeks with zero manual lead assignment and no lead unanswered past the 15-minute limit.

## What exists today (checked 2026-11-24 in the three site repos)

| | junkyardgold.com | tagorefusion.com | usedenginetransmission.com |
|---|---|---|---|
| Repo / VPS folder | `DoReactNow/junkyard_gold` · `/opt/junkyard_gold` | `DoReactNow/tagore_fusion` · `/opt/tagore_fusion` | `UsedEngineTransmission/web` · `/opt/UsedEngineTransmission` |
| Lead store | Postgres (Prisma), cuid + ref `JG-XXXXXX` | SQLite (Drizzle), integer id + ref `TF-1xxxx` (can be null) | SQLite (Prisma), cuid + ref `UET-XXXXX` |
| Lead forms | quote form (`/api/leads`), checkout | quote, order request, text-me-price, checkout draft, checkout, inbound text | quote (`/api/leads`), checkout draft, checkout |
| Status values | new · contacted · quoted · won · lost (all three) | same | same |
| Staff login | shared password (no staff names in prod) | shared password + typed name | shared password + typed name (12 h) |
| How staff reply | SMS via RingCentral in `/admin/inbox` | SMS + AI drafts | SMS composer |
| "First reply" today | `firstReplyAt` set by staff text or "logged call" (auto texts don't count) — same idea on all three | | |
| Alert email to | adam@tagoreautoparts.com | adam@tagoreautoparts.com | adam@tagoreautoparts.com |
| Lead webhook / API | none | none | none |

Consequences for the design:
- Connect keys every lead on **(site, site's own lead id)**; the ref (`JG-…`) is only a label.
- Staff keep replying by text **from each site's admin** in Phase 1, so the site must tell Connect when the first reply happens. Connect can't see RingCentral itself.
- Assignee on the sites is a plain name, so Connect sends the person's display name back.
- Notes on the sites are one overwritable field, so Connect keeps its own notes and timeline, and syncs a summary back.
- Card data is **never** sent to or stored in Connect (see the security note at the bottom).

## Steps

- [ ] **1.1 Lead data model v1 + tenant guard**: lead sources (one per website, with secret, shift hours, rotation), rotation members, leads v1 (part, vehicle, location/time zone, site ids, reply due time), lead timeline (received, assigned, reassigned, replied, status, notes), staff availability (on shift / away). Postgres row-level security on all org tables (carried over from Phase 0).
- [ ] **1.2 Intake API + Lead sources screen**: signed webhook endpoint per source, field mapping, phone/email normalising, duplicate matching (same phone or email within 24 h), "Send test lead" button; Settings → Lead sources (design `LeadSources`).
- [ ] **1.3 Site connector — Junkyard Gold first**: in the site repo, on every new lead send it to Connect (with retry), and add a signed endpoint so Connect can push status/assignee/notes back. Also send "first reply happened" events (staff text, logged call). Deployed on its own; Tagore Fusion and UET follow in 1.8.
- [ ] **1.4 Assignment**: round-robin among the source's selected people who are on shift (shift hours in IST) and not Away; Away/on-shift toggle in Connect; "new lead" push to the assignee (high priority) and a live update in the inbox.
- [ ] **1.5 15-minute first-reply limit**: timer per lead; no reply → reassign to the next person + alert admin; reply detected from the site (text/call) or in Connect (logged call).
- [ ] **1.6 Leads inbox + lead detail** (design `LeadsInbox`, mobile `MLead`): filters (all open, unassigned, past limit, mine, won), timer, status, notes, follow-up reminders, manual reassign, customer local time.
- [ ] **1.7 Sync back to the sites** (Connect wins on conflict): status, assignee, notes summary; retries for 24 h; per-source health.
- [ ] **1.8 Connectors for Tagore Fusion and Used Engine Transmission** (same as 1.3).
- [ ] **1.9 Email backup intake**: read lead-alert emails from a mailbox, match to existing leads (duplicates ignored), create the lead if the webhook missed it. Card emails are skipped.
- [ ] **1.10 Lead dashboard** (design `LeadsDashboard`): tonight / week / month, by website, by salesperson, median first reply, past-limit list, source health.
- [ ] **1.11 Pilot**: Junkyard Gold live first, then all three; watch for two weeks against the Done-when.

## Decisions needed from Amit

1. **Shift hours (IST)**: e.g. 6:30 PM – 3:30 AM, Mon–Sat? Same for all three sites?
2. **Rotation per site**: who receives leads from each website (name + work email; they sign in to Connect with it).
3. **Changing the three site repos**: steps 1.3 and 1.8 add code to them, and a push to their `main` deploys to production. OK to work in them, one site at a time, with your go-ahead before each deploy?
4. **Email backup mailbox**: all lead emails go to adam@tagoreautoparts.com. Suggested: a new Gmail (e.g. `jdconnect.leads@gmail.com`) that adam@ auto-forwards lead emails to; Connect reads it with an app password.
5. **What counts as the first reply**: suggested: a staff text or a logged call (automatic texts and AI auto-replies don't count).
6. **After 15 minutes with no reply**: suggested: move to the next on-shift person, then keep moving every 15 min; alert Amit (owner) on the first miss. Who else gets the alert?
7. **Which lead types are timed**: suggested timed: quote, order request, checkout. Shown in the inbox but not timed: abandoned checkout, text-me-price, inbound text from an unknown number.

## Security note (outside Connect, needs its own fix)
All three sites' checkout flows email the **full card number and CVV**, and Tagore Fusion + UET also store them in
their databases (lead notes / conversation notes). Storing a CVV after authorisation is not allowed under card rules
(PCI DSS), and a leaked mailbox or database would expose every card. Connect will never ingest these fields. The
sites should stop emailing/storing full card data. This is a separate task in those three repos.
