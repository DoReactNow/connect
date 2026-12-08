# Website vs phone app — what the phone is missing (2026-12-09)

Every website feature checked against the phone app (code read screen by screen; key gaps spot-checked). "Same" items
aren't listed — chat basics, threads, reactions, polls, schedule send, GIFs, files, forward, saved, sections, status,
out of office, profile, sign-in, leads inbox and detail all match.

**Phone build needed?** Items marked 📦 need a new phone build from the app stores (new phone capability); everything
else can go out as an over-the-air update.

## A. Daily staff work — done 2026-12-09

All of group A is built and was checked on the iPhone. A8 (voice notes) is dropped — Amit 2026-12-09: not needed.
Also fixed: the iPhone ignored the first tap with the keyboard open (lists now let taps through) and right after a
pop-up sheet closed (sheets now open inside the screen instead of as a separate system pop-up).

**Opening a chat on Android (fixed again 2026-12-09, after the first update):** Amit's Android phone still showed the
chat scrolling down from older messages. The first fix hid the list for up to 1.2 s while it scrolled down, so it
depended on timing (slow network, pictures and link previews still loading). The chat list is now drawn upside down
(newest message first, at the bottom), like most chat apps, so it opens at the newest message with nothing to scroll
— on Android and iPhone. Checked on the Android emulator and iPhone simulator with a 130-message test channel
(removed afterwards): first open and reopen, loading older pages up to the first message, sending while scrolled
up (it slides to the bottom), a message arriving live, opening a found message (lands on it, "Jump to newest" works).
File: `apps/mobile/src/app/chat/[id].tsx`. Over-the-air update, no store build.
- A1: task title, description and labels editable; assignee and reviewer pickers; add checklist items, add subtasks
  (they go in the parent's project); delete.
- A2: "Pick date & time…": a month calendar and times in 15-minute steps, with "No time" for tasks. Used for task due
  dates, "Remind me" and lead follow-ups.
- A3 + A4: On shift / Away switch in the Leads header; search by name, phone, vehicle or LD-number; filter by site
  and status.
- A5: tapping a channel or group name opens Details: About (topic, members with Admin badge, add or remove people,
  rename, archive, leave, delete), Pinned, Files, Tasks.
- A6 + A9: @mention suggestions while typing (people, teams, @channel, @here); formatting bar (bold, italic,
  strike, link, list, code).
- A7: "Threads" chip on Chats opens the threads you follow, with new-reply counts.
- A10: "Seen by N" on your newest message in groups and channels; tap it to see who.
- A11: "Create task" on a message opens the New task form pre-filled (title, author as assignee), so you can edit
  it before saving.

| # | Missing on the phone | Area |
|---|---|---|
| A1 | **Edit a task**: title, description, assignee, reviewer, labels, subtasks, checklist items after creating, delete | Tasks |
| A2 | **Pick any due date and time** (now only Today / Tomorrow / Next week / none); also custom time for "Remind me" and lead follow-up | Tasks, Chat, Leads |
| A3 | **On shift / Away toggle for leads** (server already supports it) | Leads |
| A4 | **Leads search and filters** (name, phone, site, state, agent, dates) | Leads |
| A5 | **Channel info**: members list, remove member, Files / Pins / Tasks tabs, rename, topic, archive | Chat |
| A6 | **@mention suggestions while typing** (and @channel / @here) | Chat |
| A7 | **Threads inbox** (threads you follow) | Chat |
| A8 | ~~Record voice notes~~ — not needed (Amit 2026-12-09) | Chat |
| A9 | **Formatting toolbar** (bold, italic, list, link, code) | Chat |
| A10 | "Seen by" — who read your message in groups and channels | Chat |
| A11 | Create task from a message with an editable form (now one tap, no fields) | Chat |

## B. Tasks beyond "My tasks" — built 2026-12-09 (not published yet)

All of group B goes out over the air (no store build). Checked on the iPhone simulator (as Karan, a member) and the
Android emulator (as Priya, an admin); test data removed afterwards. No phone design boards exist for projects, board,
calendar or the dashboard, so these follow the website boards (TasksBoard, TasksCalendar, TasksDashboard) in the
phone's style.
- B1: Tasks → "Projects" chip → projects list (★ favourites first, private / team icons, open counts, show archived,
  long-press to favourite). Project screen: progress, members, List / Board / Calendar, filter (person, priority,
  label, status, all done) and sort; ★, settings, archive and "open channel" in the header. Board: swipe between
  columns; long-press a card → "Move to…" (no drag on the phone). New project / project settings (name, colour,
  who can see it, members, custom fields). Files: app/projects.tsx, app/project/[id].tsx, app/project-edit.tsx,
  components/tasks/{board,calendar,task-row}.tsx.
- B2 + B3: Tasks tab chips My tasks / Assigned by me / To review (with counts); Today / Upcoming / Overdue / Done
  (last 7 days); search; "Filter and group" (priority, project, group by due date / project / priority / status).
  Owners, admins and managers get "⋯" → Manager dashboard (period, project filter, KPIs with trends, workload,
  overdue by person, waiting for review, project progress) and Automations & templates.
- B4: task screen rows Start, Repeat, Estimate, Time logged (+30m), Blocked by / Blocking, project custom fields;
  Attachments (photo, camera, file; opens in the phone's own preview); "Ask for a change…" for the assignee with the
  reviewer's Accept new date / Keep the original banner.
- B5: quick-add sheet has a project picker and "More options" → full form (template, description, assignees,
  project, due, priority, needs review + reviewer, labels, checklist, save as template).
- B6: Automations & templates screen: rules in plain words, on/off, delete, new automation; templates list + delete.
- Server: the phone can now call board move, blocked-by, ask / answer a date change, project save / archive /
  favourite, automations and templates; new feeds /api/m/projects, /api/m/projects/<id>, /api/m/tasks-dashboard,
  /api/m/task-automations.
- Website fix found on the way: saving project settings on the website unlinked the project's channel. Fixed.

Not on the phone (website only for now):
- Dashboard "Export CSV" (the in-app browser can't carry the phone's sign-in; needs a short-lived download link).
- "Due time zone" picker (the phone uses your profile time zone, like the task screen).
- "More options" from the chat attach "Task" tile (the full form can't post the task card into a chat without a
  message yet).
- Editing an existing automation (same as the website: create, on/off, delete).


| # | Missing on the phone |
|---|---|
| B1 | Projects: list, board (kanban), calendar, create, archive, favourite |
| B2 | "Assigned by me", "To review", manager dashboard, Completed list |
| B3 | Task search, group and sort |
| B4 | Attachments on tasks, recurring tasks, blocked-by, estimate / time logged, ask for a new date |
| B5 | New task: description, reviewer / needs review, template, project picker |
| B6 | Automations and templates |

## C. Home, search, account — built 2026-12-09 (not published yet)

All of group C goes out over the air, except opening invite links straight in the app (📦 below). Checked on the
Android emulator (Priya, admin) and iPhone simulator (Karan, member); test data removed afterwards.
- C1 Home: This week strip (‹ › weeks, tap a day for its tasks), Threads you follow (Mark read), Daily digest switch
  (In app / Email), ✕ on catch-up channels, "AI summary" button on catch-up channels and threads (tap to ask; the
  website asks automatically — on the phone that would ask once per channel every time Home opens).
- C2 Activity: Reply in place on chat items (goes into the thread when the message has one), Create task from an item,
  unread-only switch (filtered on the server).
- C3 Search: one search for messages, tasks, leads, files, people and channels (only the kinds you may search), tabs
  with counts, From / Date / Mentions me / Has a file filters; "Search in this chat" unchanged.
- C4 Leads tab → chart button → Leads dashboard (for people who see more than their own leads): shift / 7 / 30 days,
  filters, tiles, by website, by salesperson, past the time limit, source health. You → Team dashboard (owners,
  admins, managers): per-person open / overdue / in review / done, leads, last active; sort + department filter.
- C5 You → Signed-in devices (sign out one / all others); Notifications → keyword alerts + "Email me a summary of
  missed messages"; You → Density, Clock (12/24-hour), Week starts on.
- C6 Start screen: paste an invite link; create an organisation in the app (also You → Switch organisation → New
  organisation).
- C7 Person profile: their tasks (you can see) + "Create task for <name>".
- Security fixes found while building: the new leads dashboard feed would have sent each site's signing secret and
  sync address (fixed before publishing — only name / health fields go out); the manager task dashboard feed (live
  since group B) no longer sends people's emails; search no longer sends file storage paths.

📦 Needs a new store build (iPhone + Android) — Amit to decide: tapping an invite link in an email opens the app
(app links / universal links for app.jdconnect.in + two small files on the website). Until then: paste the link
on the Start screen.

Not on the phone (website only for now): leads dashboard Export and custom date range; search's "In" (any chat)
filter, custom dates and sort; the website's invite + get-the-apps steps after creating an organisation.


| # | Missing on the phone |
|---|---|
| C1 | Home: AI summary, this/last week view, threads you follow, daily email digest switch |
| C2 | Activity: reply inline, create task from an item, unread-only filter |
| C3 | Search: people, files, channels, tasks and leads (phone searches messages only) |
| C4 | Leads dashboard / stats; manager team dashboard |
| C5 | Signed-in devices list and "sign out other devices"; notification keywords and email summary; 12/24-hour clock, week start, density |
| C6 | Open an invite link straight in the app; create an organisation in the app (now opens the website) |
| C7 | Person profile: their tasks, "create task for them" |

## D. Admin and owner settings (none are on the phone)

Members & invites, roles, teams & locations, chat / task / lead settings, lead sources, lead access, export, security
policy, IP access, audit log, integrations & API keys, billing, SSO, custom emoji admin.
Suggestion: bring **Members & invites** (invite, change role, deactivate) and **custom emoji** to the phone; keep the
rest website-only and add a "Open on the website" link in You → Settings for admins.
