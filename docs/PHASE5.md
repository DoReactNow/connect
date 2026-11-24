# Phase 5 — Home, Activity, dashboards: step checklist

One place to start the day: what needs you, what's due, what you missed — and a dashboard so managers stop asking
for status in chat.

**Done when:** managers stop asking for status in chat; they read the dashboard.

## Decisions

Defaults used while building — **Amit to confirm** each one before the pilot.

1. **Dashboard visibility (Amit to confirm):** managers see only their **direct reports** = people who are *members*
   (not managers) of a team the manager manages (Settings → Teams & locations). Owners and admins see everyone except
   guests. Members and guests don't get the dashboard. A manager with no team sees "No direct reports yet" (Phase 3's
   task dashboard still shows managers without teams all tasks — unchanged). The page shows team totals first and a
   note that the numbers are for helping, not ranking (risk R09).
2. **AI catch-up summaries (Amit to confirm):** a per-organisation switch in Settings → Features, **off by default**.
   Only channels and private channels the person is in — **never DMs or groups** (R08). Summaries are made only when
   someone presses "AI summary" (nothing is sent automatically). Model `claude-haiku-5-5` via the Anthropic API, key
   from `ANTHROPIC_API_KEY` on the server. Message text goes to Anthropic for that request; each summary is written to
   the audit log (who, which channel, how many messages — not the text). Without a key people see a clear
   "not set up" message, and Settings shows a warning under the switch.
3. **"Needs you" rules (Amit to confirm):**
   - an @mention of you (last 7 days) that you haven't answered — a later message from you in the same channel
     (or the same thread) or an emoji reaction on it counts as answered;
   - a DM / group whose last message is from someone else (last 7 days);
   - tasks waiting for your review (owners/admins also see "any admin" reviews, as in Phase 3);
   - your leads with no first reply that are past the reply limit, or within 5 minutes of it (leads module on only).
   Late leads are shown first. Snooze: 1 hour, 3 hours or "until tomorrow" (18 h); a new DM message brings the
   conversation back.
4. **"This week"** on the dashboard = since Monday 00:00 in the viewer's own time zone (D10). Reply time = lead
   received → first reply, timed leads only.
5. **Search permissions:** messages and files only from conversations you belong to; channels = public ones plus
   private ones you're in (guests: only ones they're in); people = everyone in the org (guests: only people they share
   a conversation with); tasks = Phase 3 visibility (not for guests); leads = only with the leads module, not for guests,
   members see only leads assigned to them (D06).

## Steps

Built 2026-11-24 (5.1–5.6) on branch `worktree-agent-a967c9be0bf042009`.

- [x] **5.1 Home smart inbox** (`/`): greeting in your time zone, "Search or jump to… ⌘K", Needs you (Reply / Approve /
  Open / Snooze), Tasks due today (tick to complete; overdue first, done today struck through), Catch up (channels
  with unread, @ count, AI summary when on), Threads you follow (new replies, who replied, Mark read; opening a thread
  marks it read), This week (tasks due per day). Desktop-notification controls moved to a fold at the bottom of Home
  ("Desktop notifications on this device").
- [x] **5.2 Activity feed** (`/activity`): filters All / Mentions / Threads / Direct messages / Tasks / Leads with
  unread counts (Tasks hidden for guests, Leads only with the module), "Unread only" switch, day groups in your time
  zone, ✓ to mark one read, "Mark these read" for the current filter, "Mark all read", "Older activity" paging.
  Opening an item marks it read (`/activity/open/<id>`, only redirects inside Connect).
- [x] **5.3 Search results page** (`/search?q=`): All / Messages / Files / People / Channels / Tasks / Leads tabs with
  counts, From / In / Date (today, 7 days, 30 days, or after/before) / Has a file / Mentions me filters, highlighted
  matches, "Jump to message". The ⌘K palette's last item is now "See all results for …". Fixed a Phase 2 bug: the
  chat search date filters failed (dates in raw SQL).
- [x] **5.4 Manager dashboard** (`/team`, "Team" in the top bar for managers, admins and owners): totals (open,
  overdue, done this week, average first reply), then per person: open / overdue / in review / done this week tasks,
  leads open / replied this week / average reply / missed limit (leads on), last active (latest sign-in activity,
  message or task change), team and job title; sort by name, overdue, done, last active.
- [x] **5.5 AI catch-up summaries** behind Settings → Features → "AI catch-up summaries" (off by default).
- [x] **5.6 Demo data + tests**: `pnpm db:seed` adds unanswered mentions, waiting DMs, a followed thread with new
  replies, `#client-demo` shared with Neha (guest), a lead past the limit for Ravi, and Activity of every kind.
- [ ] **5.7 Phone app Home tab** (MHome / MActivity boards) — not built; web first.
- [ ] **5.8 Pilot**: managers use Team dashboard instead of asking in chat for two weeks.

## What was tested

- `pnpm typecheck` (all packages), `pnpm --filter @connect/db test` (10 unit), `test:db` (27 database tests, 7 new in
  `packages/db/test/home.test.ts`: time-zone day/week bounds; Needs you — mention answered by reply / reaction, DM
  waiting, snooze and un-snooze on a new message, reviews, late vs not-yet-late leads, leads off, other org sees
  nothing; search — private channel hidden, members' own leads only, guests get no tasks/leads/public channels and
  only people they share a conversation with, leads off, from/date filters; dashboard scope — manager → direct
  reports only, admin → everyone but guests, member → nobody, manager without teams → nobody, per-person numbers,
  last active; followed threads + mark read; summary input never for DMs or non-members; activity filters, unread
  counts, paging).
- Web app on port 3105 with the demo seed, signed in as **priya** (admin): Home, Activity (filters, unread only,
  open → marks read), Search, Team (everyone), Settings switch → AI summary shows "not set up" without a key;
  **ravi** (manager): Home shows the late lead first, Team shows only Ananya and Karan; **neha** (guest): Home without
  tasks, Activity without Tasks/Leads, Search without tasks/leads, `/team` redirects home. Checked in dark mode and at
  phone width.
- **Not tested:** a real call to Anthropic (no key in this environment). The request code follows the Anthropic SDK
  (`@anthropic-ai/sdk` 1.12.0) and typechecks.

## Setting up AI summaries (Amit, when you decide "on")

1. Create an API key at console.anthropic.com (organisation billing).
2. Add it as a GitHub secret `ANTHROPIC_API_KEY`. The deploy workflow (`.github/workflows/deploy.yml`) writes the
   server's `.env` from a fixed list of secrets, so it needs one more line to pass this key — **not done yet** (deploy
   files weren't touched in this phase). The web container already reads everything in `.env`.
3. Settings → Features → AI catch-up summaries → on.

## Left for later

- Phone app Home / Activity tabs (boards MHome, MActivity).
- "Daily digest" (board: summary email / in-app every weekday 9 AM) — not built.
- Activity board's right-hand preview pane (message in context with Reply / Create task) — items open the message
  instead.
- AI summaries are not cached — each press is a new request (cheap with Haiku; cache if usage grows).
- Reply-time numbers count only timed leads; untimed kinds (abandoned checkout, texts) are left out on purpose.
