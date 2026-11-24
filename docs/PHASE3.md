# Phase 3 — Tasks: step checklist

Assign work inside the organisation and track it to done. Runs while the Phase 2 chat pilot (to 2026-12-01) and the
Phase 1 leads pilot (to 2026-12-08) continue.

**Done when:** lead follow-ups and daily operations are tracked as tasks in Connect for two weeks.

## Steps

- [ ] **3.1 Task data model + tenant guard**: projects (name, key, colour, members, linked channel), tasks (number
  per org e.g. `JD-128`, title, description, status, priority, assignees, reviewer, due date/time, labels,
  subtasks, checklist, recurrence, source message / lead, board order), comments, attachments, activity log,
  watchers. Row-level security like chat and leads.
- [ ] **3.2 Quick add**: one line like `Send GST invoice to Acme @Neha #Billing !high Fri 5pm` → shows the parsed
  chips (person, project, priority, date) before saving; dates in IST, stored in UTC (decision R10).
- [ ] **3.3 Views** (designs `TasksMy`, `TasksList`, `TasksBoard`, `TasksCalendar`): My Tasks (Today, Upcoming,
  Overdue, Completed), Assigned by me, project List / Board (drag between columns) / Calendar, filters and sort.
- [ ] **3.4 Task drawer** (design `TaskDrawer`): status, assignees, reviewer, due, priority, labels, description,
  checklist, subtasks, comments with @mentions, attachments (≤ 2 MB, same rules as chat), activity history,
  repeat (daily / weekdays / weekly / monthly).
- [ ] **3.5 Tasks in chat** (designs `TaskFromMessage`, `ChannelTasks`): "Create task" on any message (prefilled,
  links back to the message), live task card posted in the channel, `/task …` in the message box, a Tasks tab in
  each channel.
- [ ] **3.6 Review + send back** (design `TaskSendBack`): "Requires review" per task → assignee sends for review →
  reviewer marks done or sends back with a reason (task returns to In progress, reason in the history).
- [ ] **3.7 Notifications**: assigned to you, due in 1 hour, overdue (once, 10:00 AM IST next day), comment /
  @mention, review requested, sent back, completed (to the creator). Settings → Notifications gets a Tasks section.
- [ ] **3.8 Lead follow-ups as tasks**: setting a follow-up on a lead creates (or moves) a task "Follow up: <customer>
  (<site>)" for the lead's assignee; finishing the task can mark the follow-up done.
- [ ] **3.9 Manager dashboard** (design `TasksDashboard`): open, overdue, due this week, completed, average time to
  complete, workload and overdue by person, waiting for review, project progress.
- [ ] **3.10 Phone layout** (designs `MTasks`, `MQuickAdd`) in the web app: My Tasks and quick add work well on phones.
- [ ] **3.11 Pilot**: two weeks of lead follow-ups and daily ops in Connect tasks.

## Decisions needed from Amit (suggested answers in brackets)

1. **Who can assign tasks to whom?** [Anyone can assign to anyone in the organisation. Connect has no
   "reports to" yet, so "direct reports only" would need that added first.]
2. **Who sees which tasks?** [Owners, admins and managers see all tasks. Members see tasks they created, are
   assigned to, review or watch, plus all tasks in projects they're a member of. Private projects stay private.]
3. **Task numbers**: [`JD-1`, `JD-2`… for JD Fusion — short prefix per organisation, editable in settings.]
4. **Reminders**: [1 hour before the due time, and once at 10:00 AM IST the day after it's overdue — as in the
   notification design. Each person can switch them off.]
5. **Lead follow-ups → tasks (step 3.8)**: [Yes, automatically, for the person the lead is assigned to.]
6. **Manager dashboard visibility (risk R09)**: [Owners and admins see everyone; managers see everyone too for now
   (there's no team structure yet). Members don't see the dashboard.]
