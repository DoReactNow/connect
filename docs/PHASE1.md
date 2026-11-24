# Phase 1 — Leads (JD Fusion only): step checklist

One step at a time; each step is confirmed before the next. The Leads module is switched on for JD Fusion only.

**Done when:** two weeks in which every lead from the three sites shows up in Connect within a minute, and no timed lead goes unanswered past the reply limit without the alert firing.
(Changed 2026-11-24: assignment is done by an admin, not automatically — see decision 2.)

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

- [x] **1.1 Lead data model v1 + tenant guard**: lead sources (one per website, with secret), lead settings per org (shift hours, assignment mode, reply limit + what happens when it's missed + who is alerted), optional rotation members, leads v1 (part, vehicle, location/time zone, site ids, timed or not, reply due time), lead timeline (received, assigned, reassigned, replied, status, notes), staff availability (on shift / away). Postgres row-level security on all org tables (carried over from Phase 0).
- [x] **1.2 Intake API + Lead sources screen**: signed webhook endpoint per source, field mapping, phone/email normalising, duplicate matching (same phone or email within 24 h), "Send test lead" button; Settings → Lead sources (design `LeadSources`).
- [x] **1.3 Site connector — Junkyard Gold** — live on junkyardgold.com (2026-11-24); a real quote arrived in Connect. Next: switch on sync back in Settings → Lead sources.: in the site repo, on every new lead send it to Connect (with retry), and add a signed endpoint so Connect can push status/assignee/notes back. Also send "first reply happened" events (staff text, logged call). Deployed on its own; Tagore Fusion and UET follow in 1.8.
- [x] **1.4 Assignment**: new leads arrive **Unassigned** and admins get a "new lead" push; an admin assigns from the inbox (assignee gets a high-priority push). Settings → Leads lets the admin switch a source to automatic round-robin later (on-shift people only, skipping Away). Shift: 8:00 PM – 6:00 AM IST, Mon–Sat, editable in settings.
- [x] **1.5 Reply limit (default 15 min)**: timer on timed leads; when missed, do what Settings → Leads says (default: alert the owner; options: also reassign to the next on-shift person, repeat every N min, extra people to alert). Reply detected from the site (staff text / logged call) or in Connect (logged call).
- [x] **1.6 Leads inbox + lead detail** (design `LeadsInbox`, mobile `MLead`): filters (all open, unassigned, past limit, mine, won), timer, status, notes, follow-up reminders, manual reassign, customer local time.
- [x] **1.7 Sync back to the sites** (switched on for all three, 2026-11-24) (Connect wins on conflict): status, assignee, notes summary; retries for 24 h; per-source health.
- [x] **1.8 Connectors for Tagore Fusion and Used Engine Transmission** — linked + live on tagorefusion.com and usedenginetransmission.com (2026-11-24). Confirm with a test quote each, then switch on sync back.
- [ ] ~~1.9 Email backup intake~~ — **postponed** (decision 4). Without it, a lead is only missed if a site can't reach Connect for 24 h (the site retries).
- [x] **1.10 Lead dashboard** (design `LeadsDashboard`): tonight / week / month, by website, by salesperson, median first reply, past-limit list, source health.
- [~] **1.11 Pilot** — **running 2026-11-24 → 2026-12-08.** All three sites send leads; sync back is on for all three.
  Check weekly on Leads → Dashboard (Last 7 days): every site "Receiving", "Unanswered past limit" handled, no "Sync failing".
  Phase 1 is done when the two weeks pass with every lead arriving and no timed lead past the limit without an alert.: Junkyard Gold live first, then all three; watch for two weeks against the Done-when.

## Decisions (Amit, 2026-11-24)

1. **Shift hours**: 8:00 PM – 6:00 AM IST, Monday–Saturday, same for all three sites (editable in settings).
2. **Assignment**: every new lead lands in the admin's Leads inbox as **Unassigned** and stays there until an admin assigns it. Automatic round-robin exists only as an option in settings, off by default.
3. **Site repos**: OK to change them, one site at a time. Every change stays inside that site's own folder/repo (nothing shared or mixed between sites or with Connect). Amit approves each deploy.
4. **Email backup**: later; not part of Phase 1 for now.
5. **First reply** = a staff text or a logged call. Automatic texts and AI auto-replies don't count.
6. **Missed reply limit**: configurable in Settings → Leads (minutes, what happens, who is alerted). Default: alert the owner; reassigning is an option.
7. **Timed leads**: quote, order request, checkout. Shown without a timer: abandoned checkout, text-me-price, inbound text from an unknown number.

Unassigned leads: the timer still runs from when the lead arrived, so a lead nobody picked up also raises the missed-limit alert.

## Security note (outside Connect, needs its own fix)
All three sites' checkout flows email the **full card number and CVV**, and Tagore Fusion + UET also store them in
their databases (lead notes / conversation notes). Storing a CVV after authorisation is not allowed under card rules
(PCI DSS), and a leaked mailbox or database would expose every card. Connect will never ingest these fields. The
sites should stop emailing/storing full card data. This is a separate task in those three repos — **Amit will handle it later** (2026-11-24); not in Phase 1.

## Built (2026-11-24) — where things are

| Piece | Where |
|---|---|
| Lead tables + tenant guard (row-level security) | `packages/db/src/schema/leads.ts`, migrations `0001`–`0003` |
| Intake (created / updated / replied / deleted), duplicates, card scrubbing | `packages/db/src/leads/intake.ts`, webhook `apps/web/src/app/api/hooks/leads/[sourceId]` |
| Assignment, round-robin, shift hours, reply limit, follow-ups | `packages/db/src/leads/core.ts`, `jobs.ts`, `shift.ts`; worker tick every 30 s |
| Sync back to the sites (signed, retries ~24 h) | `packages/db/src/leads/jobs.ts` + worker `leads` queue |
| Leads inbox, lead detail, dashboard, CSV export | `apps/web/src/app/(app)/leads/*` |
| Settings → Leads, Settings → Lead sources | `apps/web/src/app/(app)/settings/*` |
| Contract between sites and Connect | `docs/LEAD_SYNC_API.md` |
| Site connectors (not deployed) | branch `connect-leads` in `junkyard_gold`, `tagore_fusion`, `UsedEngineTransmission`; each has `CONNECT_INTEGRATION.md` |
| Tests | `packages/db/test/*.test.ts` (run in CI against a throwaway Postgres) |

Notes from the site connectors:
- First reply is reported by each site when staff text from its admin or press "I called them"; automatic/AI texts are not reported.
- Junkyard Gold and UET never delete leads, so they never send `lead.deleted`; Tagore Fusion does (abandoned drafts).
- Tagore Fusion's quote leads have no city/state; Connect works out state + time zone from the ZIP when there is one.
- Each site stores only the customer's own note for Connect — never the staff/card notes.
- Tagore Fusion's local `main` had one unpushed README commit (from 2026-11-23); it will go out with the connector.

## Added 2026-11-25: "5 min left to reply" warning
5 minutes before the reply limit (and before each repeat check), the person the lead is with gets one high-priority
push: "N min left to reply · {site}" — "{lead} will move to the next person at {time}" (or "…the reply limit ends at
{time} and admins are alerted" when reassignment is off). Not sent for unassigned leads, replied leads, or when the
person got the lead less than 5 minutes before the deadline. Goes through Do not disturb like all lead alerts.
Doesn't change the limit, reassignment or admin alerts. Code: `processReplyWarnings` in packages/db/src/leads/jobs.ts
(worker tick every 30 s), column `leads.warned_for_at` (migration 0019), test in test/leads.test.ts.

