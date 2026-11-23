# Claude Design prompts for Connect

Use these in Claude Design. Send **Prompt 1** first, with the reference image attached. It sets up the design system and the main chat screen. After that, send Prompts 2 to 7 one at a time in the same project. Each later prompt builds on the system from Prompt 1.

---

## Changes I suggest compared with the reference image

The reference (the "slothui" dashboard) is a good **style** reference: airy, soft grey canvas, rounded white cards, indigo accent and a friendly sans-serif type. Its **layout** is a single conversation inside a project dashboard, though, which is not how a chat app works. These are the changes, and they are already written into the prompts:

1. **Add a conversation list.** The reference has no list of chats or channels. A chat app needs one. Layout: a slim **icon rail** on the far left, then a **conversation list**, then the **message pane**, then an optional **details panel** on the right.
2. **Remove the call buttons.** Connect has no calls for now, so the phone and video icons on the profile panel come out. In their place go **Message**, **Assign task** and **Email**.
3. **Add a message composer.** The reference doesn't show one. It is the most-used control in the app.
4. **Replace the breadcrumb header.** "My Project > Tasks > Messages" becomes a conversation header: channel name, topic, member avatars, and tabs for **Messages / Tasks / Files / Pins**, plus in-channel search.
5. **Show fewer read receipts.** The reference puts "Sent" under every bubble, which is noisy. Show the status (ticks) only on your **latest** message. Older messages show the time on hover.
6. **Make the profile panel fit a workplace.** "Work experience" and "Play Gacha Games" become **local time, status, department, manager, contact, open tasks and shared channels**.
7. **Swap the upsell card.** It becomes an **onboarding checklist** for new orgs, or a "Get the desktop app" card. The Pro upsell is shown only to admins on the Free plan.
8. **Check contrast.** Some light grey text in the reference fails WCAG AA. All text should reach 4.5:1.
9. **Design dark mode and a compact density** from the start, not as an afterthought.
10. **Use the Connect brand.** Use Connect's own logo and wordmark, not the reference's. The indigo stays as a placeholder brand colour until you send final brand colours.

---

## Prompt 1: Design system and main chat screen (attach the reference image)

```
You are designing "Connect" (website jdconnect.in) — a modern team chat + task management app for companies of any size (multi-tenant SaaS, Indian market first, used worldwide). It replaces Zoho Cliq / Slack for internal communication. NO audio/video calls in this product (do not add call buttons). It runs on web, desktop (Windows/macOS/Linux — same UI as web inside a native window), and mobile.

STYLE REFERENCE: the attached image. Match its visual language — airy layout, soft cool-grey app background (#F4F6FA-ish), white rounded cards/panels (radius 12–16px), hairline borders (#E6E8EF) instead of heavy shadows, a vivid indigo accent (placeholder brand: #5B4FE9, hover #4A3FD6, tint #EEF0FF), friendly geometric sans-serif (Inter or "Plus Jakarta Sans"), generous whitespace, pill-shaped count badges, outline icons (Lucide-style, 1.5px stroke). Do NOT copy the reference's logo, brand name or content — this is Connect.

DESIGN SYSTEM — create it first as a reusable foundation:
- Color tokens: background, surface, surface-raised, border, text-primary (#141824), text-secondary (#5A6275), text-muted (must still pass WCAG AA 4.5:1), brand (indigo scale 50–900), success (green), warning (amber), danger (red), info; presence colors (online green, away amber, busy/DND red, offline grey). Provide LIGHT and DARK themes (dark: near-black blue-grey #0F1218 background, #171B23 surfaces, indigo slightly lighter for contrast).
- Type scale: Display 28/34 semibold, H1 22, H2 18, H3 15 semibold, Body 14/20, Small 13, Caption 12. Tabular numbers for times and counts.
- Spacing 4px grid; two densities: Comfortable (default) and Compact.
- Components: buttons (primary, secondary/outline, ghost, danger; sm/md), icon buttons, inputs, search field, select, checkbox, toggle, tabs, pill badges (count + "new" dot), avatar (sizes 20/24/32/40/64, with presence dot, and stacked avatar group), status chip, tooltip, dropdown menu, modal, side drawer, toast, empty state, skeleton loaders, date divider, unread "New messages" divider line.
- Message components: incoming message (white card bubble with border, like the reference), outgoing message (indigo filled bubble, white text, like the reference), grouped consecutive messages from the same sender (avatar + name only on the first), timestamps, "edited" label, reactions row (emoji + count pills, highlighted if I reacted), thread reply summary ("4 replies · last reply 2m ago" + small avatars), link preview card, image/video attachment card, file attachment card (icon, name, size, download), @mention highlight, code block, quoted reply, system message (e.g. "Priya added Ravi to #design"), TASK CARD (see below), delivery status ticks shown ONLY on my latest message (sending / sent / read).
- Task card component (shown inside chat): compact white card with left status color bar, task number (e.g. CX-142), title, assignee avatar, due date chip (red if overdue), priority flag, status pill, and quick action buttons "Start" / "Mark done" / "Open".

MAIN SCREEN — Desktop web app, 1440×900, light theme. Four-zone layout:
1. ICON RAIL (64px, far left): org logo switcher at top (square rounded avatar of the company, with a small badge for unread in other orgs), then icons with labels on hover: Home, Chats, Tasks, Activity, People, Apps; bottom: Help, Settings, my avatar with presence dot (opens status menu: Available / Busy / Away / Do not disturb / Invisible + custom status + "Pause notifications").
2. CONVERSATION LIST (280px): header "Chats" + compose (pencil) button; search field "Search or jump to… ⌘K"; filter chips (All, Unread, Mentions, Threads); collapsible sections: "Pinned", "Channels" (# names, bold when unread, mention count pill in indigo), "Direct messages" (avatar with presence, name, last-message preview, time, unread badge), "Groups". Selected row uses the indigo tint background like "Home" in the reference. At bottom: a dismissible onboarding checklist card ("Set up Connect · 3 of 5 done" with progress bar) styled like the reference's upsell card.
3. MESSAGE PANE (flex): header with "# product-launch", topic line, member avatar stack + count, buttons: search in channel, pin, "Add people", details-panel toggle; tabs under header: Messages · Tasks (12) · Files · Pins. Body: realistic conversation for an Indian tech company team — date divider "Yesterday", messages from Priya Sharma, Ravi Kumar, Ananya Iyer, a link preview, an image attachment, a message with reactions (👍 4, 🎉 2), a thread summary, a system message, a TASK CARD ("CX-142 · Finalise pricing page copy · Ravi · Due Fri · In progress"), "New messages" divider, and my own outgoing indigo messages. 
   COMPOSER at bottom: rounded white box with a formatting toolbar (bold, italic, strike, link, list, code), placeholder "Message #product-launch", left actions: attach (+), emoji, @mention, "/" commands; right: "Create task" icon, schedule-send (clock) and Send button (indigo). Show a typing indicator above it ("Ananya is typing…").
4. DETAILS PANEL (340px, right, collapsible) — PROFILE variant, inspired by the reference's right panel: soft gradient banner (indigo→violet→warm orange, subtle), large avatar with presence dot, name "Ravi Kumar", title "Frontend Engineer · Product team", custom status "🏗 Shipping the pricing page", local time "4:12 PM IST", action buttons: Message, Assign task, Email (NO phone/video). Sections: About; Contact (email, phone); Org (department, reports to — with avatar); Open tasks (3 compact task rows with due chips + "View all"); Shared channels (chips). 

Make it feel calm, fast, and uncluttered — less dense than Slack/Cliq, clearer hierarchy. Every interactive element needs hover and focus states. Deliver: the design system page + the main screen in light AND dark theme.
```

---

## Prompt 2: Threads, search and the inbox

```
Using the Connect design system, design these desktop screens (1440×900, light theme; also show one in dark):

1. THREAD VIEW: same layout as the main chat screen, but the right details panel shows the THREAD: header "Thread · #product-launch" with close button, the parent message pinned at top, replies below, "Also send to channel" checkbox in the thread composer, and a "Following" toggle bell.

2. HOME / SMART INBOX (Home icon in rail): replaces the conversation list + message pane with a single focused page titled "Home". Top: greeting "Good morning, Amit" + date. Sections as cards:
   - "Needs you" — mentions, DMs awaiting reply, approval requests, tasks assigned to me today (each row: source, snippet, time, quick actions Reply / Mark done / Snooze).
   - "Tasks due today" — 3–5 task rows with checkbox, priority, project, due time; overdue ones in red.
   - "Catch up" — channels with unread activity, each with a short 2-line AI summary ("AI summary" tag, can be dismissed) and "Open" button.
   - "Threads you follow" with new reply counts.
   Right side: small calendar of the week with due tasks, and a "Daily digest" toggle.

3. SEARCH (⌘K opens a command palette; full results page after Enter): palette with recent searches, jump-to (people, channels), and actions ("Create task", "Set status"). Results page with tabs: Messages · Files · People · Channels · Tasks, filters row (From, In, Date, Has: link/file/image, Mentions me), results with highlighted matches and "Jump to message" context.

4. ACTIVITY (bell icon): unified notification feed — mentions, reactions, task assigned/updated/completed, thread replies, app alerts; filters (All, Mentions, Tasks, Reactions); "Mark all read"; each item with unread dot.
```

---

## Prompt 3: Task management

```
Using the Connect design system, design the TASK MANAGEMENT module (desktop 1440×900, light theme, plus one screen in dark). Tasks are deeply connected to chat — use the same visual language.

1. MY TASKS (Tasks icon in rail): left sub-nav inside the page: My Tasks, Assigned by me, Team queue (claimable), Projects list (with colored dots), "+ New project". Main area "My Tasks" with tabs: Today · Upcoming · Overdue (count in red) · Completed. Quick-add row at top ("Add a task… type @ to assign, # for project, a date like 'Fri 5pm'"). Task rows: checkbox, task number, title, project chip, priority flag, labels, assignee avatars, due chip, comment count, status pill. Group by due date.

2. PROJECT — BOARD VIEW: project header ("Website Revamp" + icon, linked channel chip "#website-revamp", members, view switcher: List · Board · Calendar, filter/sort, "+ New task"). Kanban columns: To do · In progress · In review · Done, each with count; draggable cards showing title, labels, checklist progress (3/5), due chip, priority, assignee avatar, attachment/comment counts. Show one card mid-drag.

3. PROJECT — LIST VIEW grouped by status with collapsible groups and inline-editable columns (Assignee, Due, Priority, Status).

4. PROJECT — CALENDAR VIEW: month grid with task chips on due dates.

5. TASK DETAIL DRAWER (opens from the right, 520px): task number + breadcrumb (Project › Task), title (editable), status dropdown, "Mark done" primary button; fields grid: Assignees, Reviewer, Due date, Start date, Priority, Labels, Estimate, Recurrence ("Every weekday at 6 PM"), "Requires review" toggle; description (rich text); Checklist with progress; Subtasks; Attachments; "Created from message" link card pointing back to the chat message; ACTIVITY & COMMENTS stream at the bottom (status changes as system lines, comments as chat bubbles) with a comment composer. Show the "Send back / request changes" flow for an assignee: dialog with reason + proposed new due date.

6. CREATE TASK MODAL and the "Create task from message" flow: hovering a chat message shows a message toolbar (react, reply in thread, create task, more); clicking "Create task" opens the modal pre-filled with the message text, with the original message quoted.

7. MANAGER DASHBOARD: KPI tiles (Open tasks, Overdue, Due this week, Completed this week, Avg. completion time), "Workload by person" horizontal bar chart (open tasks per assignee, overdue portion in red), "Waiting for review" list, "Overdue by person" table, project progress bars. Clean, not chart-heavy.

8. CHANNEL "TASKS" TAB: inside a channel, the Tasks tab shows the linked project's tasks as a compact list with filters, so chat and tasks live side by side.
```

---

## Prompt 4: Onboarding, sign-in and org setup

```
Using the Connect design system, design the onboarding flow (desktop web, centered card layouts on the soft grey canvas with a subtle indigo/violet/orange gradient glow in one corner, echoing the reference banner):

1. Landing sign-in: Connect logo + wordmark, "Sign in to Connect", Continue with Google / Microsoft, email field → "Send code", divider, "Sign in with SSO", link "New here? Create an organisation".
2. 6-digit OTP entry screen with resend timer.
3. Create organisation wizard (stepper, 4 steps): (a) Org name, logo upload, URL preview "app.jdconnect.in · Acme Pvt Ltd", team size, industry; (b) Choose a template: Sales, Support, Engineering, HR, General — each card lists the channels/projects it creates; (c) Invite teammates: email chips input, "Copy invite link", CSV upload, "Import from Zoho Cliq / Slack" cards; (d) Download apps: Windows / macOS / Linux / Android / iOS cards + QR code.
4. Org switcher popover (from the rail logo): list of my orgs with unread counts, "Join another organisation", "Create organisation", and guest memberships labelled "Guest".
5. Empty states: empty channel ("This is the start of #design"), no tasks ("You're all caught up 🎉"), no search results.
```

---

## Prompt 5: Admin console, settings, integrations and billing

```
Using the Connect design system, design the ADMIN & SETTINGS area (desktop 1440×900). Layout: left settings navigation (grouped: My account / Organisation / Security / Integrations / Billing), content on the right in white cards — similar calm card style to the reference.

1. My preferences → Notifications: per-type toggles (DMs, Mentions, Threads, Task assigned, Task due, Task overdue), keyword alerts chips, "Do not disturb" schedule (work hours per weekday), "Hold mobile notifications while I'm active on desktop" toggle, "Escalate urgent messages to WhatsApp/SMS after [10] min" setting, and a NOTIFICATION HEALTH card showing each device (Pixel 8 – Android, MacBook – Desktop, Chrome – Web) with last delivered time, status (Healthy / Delayed / Not receiving) and a "Send test notification" button.
2. Appearance: theme (Light / Dark / System), density (Comfortable / Compact), accent, font size, language (English, हिन्दी, தமிழ், and more).
3. Organisation → Members: table with search, filters (role, department, status), columns (name+avatar, email, role, department, last active, status), bulk actions, "Invite people" button; member detail side drawer.
4. Roles & permissions: list of roles (Owner, Admin, Manager, Member, Guest, Client) and a permission matrix (create channels, invite, assign tasks to anyone / to reports only, manage apps, export data).
5. Security: 2FA enforcement, SSO (SAML/OIDC) setup card, allowed IP ranges, session timeout, file download restrictions, audit log table (actor, action, target, IP, time) with filters and export.
6. Integrations: tabs Installed / Directory / Build your own. Directory grid of app cards (Google Drive, GitHub, Razorpay, RSS, JD CRM, Webhooks). "Build your own": incoming webhook creation (choose channel → shows URL + secret with copy buttons and a sample cURL), API keys table (name, scopes, created, last used, revoke), "Website connector" wizard (URL, auth type, field mapping preview, schedule, output: card / widget / task). INTEGRATION HEALTH card listing failing webhooks and expired connections.
7. Billing: current plan card (Business · ₹149/active user/month), active users this month vs total members ("You only pay for 42 of 57 members"), plan comparison (Free / Standard / Business / Enterprise), invoices table with GST invoice download, Razorpay payment method.
```

---

## Prompt 6: Mobile app (iOS + Android)

```
Using the Connect design system, design the MOBILE app (iPhone 15 frame 393×852, light theme, plus 3 key screens in dark). Bottom tab bar: Home · Chats · Tasks · Activity · You.

1. Chats list: org switcher at top-left (company logo), search bar, filter chips (All, Unread, Mentions), sections for Channels and DMs with avatars, presence, preview, time, unread badges; floating compose button (indigo).
2. Conversation: header with back, channel/person name and status, tap for details; messages with the same incoming (white) / outgoing (indigo) bubbles; long-press menu (react, reply in thread, create task, copy, edit, delete); composer with +, text field, emoji, send; attachment sheet (Camera, Photos, Files, Create task, Poll).
3. Thread screen.
4. Home / smart inbox — "Needs you" and "Due today" cards.
5. My Tasks — segmented control Today / Upcoming / Overdue, swipe right to complete, swipe left to snooze; task detail full-screen with fields, checklist and comments; quick-add bottom sheet with natural-language hint.
6. Activity feed.
7. You tab: profile, status picker sheet (Available / Busy / Away / DND + custom status + clear after), notification settings, notification health, switch organisation, settings.
8. Push notification examples on the lock screen (message, mention, task assigned with "Accept" action, overdue task).
9. Android variant of the Chats list (Material-friendly adjustments: top app bar, FAB).
```

---

## Prompt 7: Desktop-specific screens

```
Using the Connect design system, design desktop-app specifics:
1. Window chrome for macOS (traffic lights integrated into the icon rail top, draggable top area) and Windows (custom title bar with minimize/maximize/close on the right) — same app UI inside.
2. System tray / menu-bar menu: Open Connect, status options (Available, Busy, Away, Do not disturb, Invisible), "Pause notifications for… 30 min / 1 hr / until tomorrow", switch org, Quit. Dock/taskbar unread badge examples (1–9, 9+, muted).
3. Native-style notification toasts (macOS and Windows) for: new DM with inline "Reply", mention, task assigned with "Accept" button.
4. Offline banner ("You're offline — messages will send when you reconnect") and reconnecting state; "Connect couldn't reach the server" error page with Retry and "Share logs".
5. Pop-out conversation window (a single chat in its own small window).
6. Update available prompt ("Connect 1.3 is ready — Restart to update").
```

---

### Tips for using Claude Design
- Keep everything in **one project** so later prompts reuse the design system.
- If a result drifts from the reference style, reply with something like: *"Closer to the reference image: more whitespace, lighter borders, softer grey canvas, indigo only for primary actions and my own messages."*
- When you have final brand colours and a logo, say: *"Replace the brand indigo scale with [hex] and regenerate all screens."*
- Export the design tokens (colours, type, spacing) as JSON or CSS variables. They will feed straight into the Tailwind config in Phase 0.
