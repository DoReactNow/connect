# UI audit — app vs the Claude Design boards (2026-11-25)

Every board in `design/boards/` was compared element by element with the code (69 boards; planning boards
PhasePlan/Risks/Components/Foundations skipped, dark boards checked only for dark-specific differences), and every
web page was opened and its main actions tried on a local copy with the demo data.

**Result: nothing is crashing, but almost every screen is "Partial" — the main layout matches, details don't.**
None of the ~60 screen boards is fully matched; 6 are missing outright (marked ✗).

## A. Broken (fix first)
1. **Task titles disappear in narrow spaces** — the chat channel's Tasks tab (and My Tasks in a small window) shows
   `JD-2  [pricing]` with no title: the other columns keep fixed widths and squeeze the title to ~5px.
   `apps/web/src/components/tasks/task-list.tsx`.
2. **Phone shows "Task" instead of the task's title** on task cards in chat — the card only stores the task number.
   `apps/mobile/src/components/chat/message.tsx`.
3. (Not a bug) "unknown error fetching the script" in the test browser = the in-app test browser blocks background
   workers; real browsers are fine.

All 38 web pages and the project List/Board/Calendar views load without errors; sending a message, opening the task
drawer and lead cards work.

## B. Web — chat, search, sign-in
- **Main / chat list**: no Threads / Pinned chips, no Pinned section, no "typing…" preview, no "Set up Connect 3 of 5"
  checklist card; org tile has no unread badge.
- **Channel header**: no options chevron; Tasks tab has no count.
- **Right panel / Profile**: no person profile (About, phone, local time, open tasks, shared channels, Message button);
  clicking a name/avatar doesn't open it.
- **Composer**: no Link, Bulleted list, Schedule send.
- **Messages**: no quoted replies; thread summary lacks replier avatars; "Sending…" state missing.
- **Task card in chat**: no status colour bar, priority pill, assignee avatar; no Start / Reopen; Mark done not primary.
- **Thread panel**: no #channel subtitle, no Following toggle, no "Also send to #channel", full composer instead of the
  compact one.
- **Channel Tasks tab**: no Open / Mine / Overdue / Done chips, linked-project link, summary footer.
- **Create task from message**: no **T** shortcut; hover bar differs (no More menu); no "View in conversation".
- **Search palette (⌘K)**: no shortcut keys, no Pause notifications, no presence/unread counts, footer hints differ.
- **Search results**: native selects + Apply instead of filter chips; no "Mentions me", no "Most relevant" sort, no
  context line.
- **Org switcher**: narrower; no member counts, unread counts, Guest section, "Join another organisation".
- **Empty states** ✗: empty channel / no tasks / no results have no icon tile or action buttons.
- **Sign-in / code**: button "Email me a code" (board "Send code"); no "Create an organisation" link, no Terms footer;
  code is one box instead of **six digit boxes**; no SSO (deferred).

## C. Web — home, activity, tasks
- **Home**: no "X assigned you a task" item; no Decline on approvals; Catch up AI summary on click (board: shown);
  no dismiss ✕; This week strip has no prev/next arrows and isn't Mon–Sun.
- **Activity**: avatar shows title initials, not the person; one badge for all task events (board: reply / done /
  due-change / reaction badges); no Reactions filter; no settings gear; preview has no real reply box or Create task.
- **My Tasks**: no Filter / Group buttons; Today tab lacks "Coming up"; nav has To review/Automations vs Team queue.
- **Project List**: no inline-editable cells / status dropdown, no assignee-name column, no ★ favourite.
- **Board (Kanban)**: + only on To do; no attachment counts; labels not colour-coded; extra Blocked column.
- **Calendar**: matches (shows 3 chips/day vs 2 + "+N more").
- **Manager dashboard**: no period switch, project filter, Export, KPI trends; sits inside the Tasks nav.
- **Task drawer**: no merged Activity & comments timeline with bubbles; no Start date, Estimate, Reviewer row, label
  chips, Source message card, file cards; status is a plain select.
- **Send back** ✗: board is a dialog (reason, "request more time", proposed date, warning); app has an inline box for
  the reviewer only.

## D. Web — leads, settings, setup
- **Leads inbox**: no **Follow-up** status (5 vs 6); header lacks "N on shift" + Sources button; assignment lacks
  avatar / round-robin line / Reassign; no More menu.
- **Leads dashboard**: website filter is chips not a dropdown; KPI wording; no avatars in By salesperson.
- **Lead sources**: no field-mapping table, Copy buttons, Add website; different layout; per-person assignment rows.
- **Appearance** ✗: only Light/Dark/System inside Profile — no density, accent, text size, language, clock, week start.
- **Notifications**: no Desktop / Mobile / Email grid, no Notification health, no keyword chips, no "urgent through DND".
- **Members**: details are a modal not a right drawer (no role edit, activity, Save); filters are dropdowns.
- **Roles**: read-only, no Client role, no role list.
- **Security**: no File downloads section; IP ranges and audit on separate pages; no "Allowed methods".
- **Integrations**: no Installed / Directory / Build your own tabs, search, category chips, logo tiles.
- **Build your own (API)**: no tabs, no Copy buttons, no signing secret.
- **Billing**: no Change plan, no active-people progress bar, layout stacked.
- **Settings everywhere**: checkboxes + Save buttons where boards use switches; no Appearance item in the nav.
- **Create-organisation wizard**: no icons on template cards; no big logo upload tile; Industry free text; step 3 has
  no email chips / invite link / CSV card; step 4 has no download cards or QR code.

## E. Phone app
- **Tab bar**: no counts on Chats/Activity, no avatar on You; Activity hides behind the Home bell when Leads is on.
- **Conversation / Thread**: flat rows instead of **bubbles with avatars**; no date / "New" dividers, typing indicator,
  read ticks; composer uses "＋" and a "Send" word instead of round icon buttons, no Emoji button; no Following /
  "Also send to channel".
- **Long-press menu**: plain list — no emoji row, preview, icons, "Remind me".
- **Attach**: text list instead of 5-tile grid (no Task, Poll, recent photos).
- **Lead detail**: no site badge, label/value rows, one-tap status chips, fixed Call + Save bar.
- **Lead push**: "Open" vs "Open lead"; no "5 min left" warning push; chat/task pushes have no Reply/Accept buttons.
- **Tasks**: no Filter, no round + button (inline field instead), priority is a flag not a labelled badge.
- **Task detail**: no status/project pills, Reviewer, avatars, chips, comment bubbles, fixed Comment / Mark done bar.
- **Quick add** ✗: no "New task" sheet with highlighted words and pickers.
- **Activity**: no Mark all read, no Reactions filter, avatar from title.
- **Status sheet** ✗: no custom status / emoji / clear-after / Busy / Invisible.
- **You**: one long page instead of grouped rows; no Pause notifications, Notification health row, Help & feedback.
- **Android chats layout** ✗: Android shows the iPhone layout.
- **Sheets**: generic centred list instead of the boards' sheets with icons and grab handle.

## F. Desktop app
- **Mac window**: title bar hidden but the web app has no drag area → window may not be movable and the traffic-light
  buttons overlap the sidebar (needs checking on a Mac build).
- **Offline** ✗: no in-app "You're offline / Reconnecting…" banner or queued-message state.
- **Tray**: no status items (Available/Busy/Away/DND/Invisible), no Switch organisation submenu, no org name.
- **Notifications**: no inline reply or action buttons.
- **Update** ✗ (in app): only a tray item + system notification; no "Connect 1.x is ready" card.
- **Windows title bar**, **Pop-out** (no pin / return), **Error screen** (Share logs, status link): partial.

## Needs a decision from Amit before building
Follow-up as a 6th lead status · Busy / Invisible statuses · Client role · Schedule send · Polls · Appearance options
(density, accent, text size, language) · File-download rules · Linux desktop build · SSO (deferred) ·
departments (Teams used instead).
