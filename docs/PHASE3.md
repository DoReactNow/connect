# Phase 3 — Tasks (+ teams, locations, IP access): step checklist

Assign work inside the organisation and track it to done — with chat and tasks in one place. Runs alongside the
Phase 2 chat pilot (to 2026-12-01) and the Phase 1 leads pilot (to 2026-12-08).

**Done when:** lead follow-ups and daily operations are tracked as tasks in Connect for two weeks.

## Decisions (Amit, 2026-11-24)

1. **Assigning**: anyone can assign tasks to anyone in the organisation.
2. **Who sees which tasks**: owners, admins and managers see all tasks — but where teams exist, a manager sees their
   own teams' work (see 6). Members see tasks they created, are assigned to, review or watch, plus everything in
   projects they belong to or that belong to their team. Private projects stay private to their members.
3. **Task numbers**: `JD-1`, `JD-2`, … (prefix per organisation, editable).
4. **Reminders**: 1 hour before due, and once at 10:00 AM the day after it's overdue — **in each person's own time
   zone**. Everyone picks their time zone (IST, US Eastern/Central/Mountain/Pacific, …) in My profile, so the US-shift
   team sees and enters dates on the right day. A task can also be pinned to a time zone (e.g. "due 5 PM Eastern").
   Each reminder can be switched off.
5. **Lead follow-ups**: setting a follow-up on a lead creates a task for the lead's assignee.
6. **Teams and locations**: an organisation can have teams (e.g. Sales – Night shift) and locations (e.g. Noida
   office). Each team has members and managers. A project can belong to a team: its members and managers can see and
   work on it. The manager dashboard shows a manager their teams; owners and admins see everyone.
7. **IP access control** (new): admins can allow-list or block IP addresses / ranges, for the whole organisation or
   per location, so office staff can only open Connect from the office network. Owners are never locked out;
   admins can exempt roles or people. Blocked attempts are logged.

## How we beat Monday.com and Slack (research 2026-11-24)

| | Monday.com | Slack (Lists) | Connect |
|---|---|---|---|
| Chat + tasks | Separate tools; chat is weak | Chat first, lists are basic | One app: create a task from any message, live task card in the channel, channel Tasks tab |
| Pricing | 3-seat minimum, seats in buckets (pay for 10 when you are 7); key features on higher plans | Per seat | Every feature for every member (pricing per active user, Phase 5) |
| Automations | Monthly action caps per plan | Workflow Builder, separate | Built-in rules ("when status → In review, notify reviewer"; "when overdue, alert manager"), no caps |
| Time zones | One per account | Per person | Per person **and** per task — built for India teams on US shifts |
| Reviews / approvals | Via add-ons | No | Review + send back with reason, built in |
| Dependencies | Higher plans | No | "Blocked by" links, blocked tasks flagged |
| Leads | Separate CRM | No | Lead follow-ups become tasks automatically |
| Access control | Enterprise only | Enterprise Grid | IP allow-list per organisation and per location for everyone |

Sources: [ClickUp review of monday](https://clickup.com/learn/topic/project-management/tools/monday/),
[Capterra monday reviews](https://www.capterra.com/p/147657/monday-com/reviews/),
[G2 monday review](https://learn.g2.com/monday-review),
[project-management.com](https://project-management.com/monday-software-review/),
[TechTarget on Slack lists](https://www.techtarget.com/enterprise-software/news/366587410/Slack-lists-drops-edging-it-ever-closer-to-project-management),
[Slack help: lists](https://api.slack.com/help/articles/224766507-To-do-lists-in-Slack-).

## Steps

Built 2026-11-24 (3.0–3.11); project filters by label/status, sorting, a "New task" form with templates and the templates list were added the same day. Checks: typecheck, 10 unit + 20 database tests, production build, browser test (quick add, drawer, review, `/task` card in chat, dashboard, teams, IP access).

- [x] **3.0 Organisation structure + access**: teams (members, managers), locations, people's location and job title,
  personal time zone, IP rules (allow / block, organisation-wide or per location, exemptions), blocked page, audit.
- [x] **3.1 Task data model + tenant guard**: projects (owner team, private/visible, linked channel, custom fields),
  tasks (`JD-n`, title, description, status, priority, assignees, reviewer, due date/time + time zone, start date,
  labels, subtasks, checklist, dependencies, repeat, source message / lead, board order, custom field values),
  comments, attachments, activity, watchers, templates, automations. Row-level security.
- [x] **3.2 Quick add**: `Send GST invoice to Acme @Neha #Billing !high Fri 5pm` → chips preview before saving.
- [x] **3.3 Views**: My Tasks (Today / Upcoming / Overdue / No date / Completed), Assigned by me, project List / Board
  (drag) / Calendar, filters (assignee, priority, label, status), sort.
- [x] **3.4 Task drawer**: everything about a task, comments with @mentions, files (≤ 2 MB), history, repeat, blocked-by.
- [x] **3.5 Tasks in chat**: "Create task" on any message, live task card in the channel, `/task …`, channel Tasks tab.
- [x] **3.6 Review + send back** with a reason.
- [x] **3.7 Notifications + reminders** in each person's time zone; task section in Settings → Notifications.
- [x] **3.8 Lead follow-ups as tasks**.
- [x] **3.9 Manager dashboard**: open, overdue, due this week, completed, average time to complete, workload and
  overdue by person, waiting for review, project progress — scoped to the manager's teams.
- [x] **3.10 Automations + templates**: simple when/then rules per project or organisation; task templates.
- [x] **3.11 Phone layout** for My Tasks and quick add.
- [~] **3.12 Pilot** — **running 2026-11-24 → 2026-12-08** (ends with the Phase 1 leads pilot). Lead follow-ups and
  daily operations tracked as tasks in Connect for two weeks.
  - **Day 1 setup (an owner/admin, ~15 min):**
    1. Settings → Tasks: check the prefix is `JD`.
    2. Settings → Teams & locations: add the location(s) (e.g. Noida office, IST), then the teams (e.g. *Sales – Night
       shift*) with their members and manager. Set each person's location.
    3. Everyone on the US shift: My profile → Time zone (or keep IST). Settings → Notifications → Tasks: leave on.
    4. Tasks → Projects → + New: *Daily operations* (whole organisation) and one per team if useful.
       *Lead follow-ups* is created by itself the first time a lead gets a follow-up date.
    5. Tasks → Automations: "When a task becomes overdue → notify the assignees' team managers".
    6. Optional, from the office: Settings → Access → add the office address as **Allow**; switch on "Only from
       allowed networks" only after one member has tested it from the office **and** from mobile data.
  - **Daily:** new work goes in as tasks (quick add, `/task` in chat, or ☑ on a message), not in chat alone;
    managers glance at Tasks → Manager dashboard; leads with a follow-up date show up in *Lead follow-ups*.
  - **Done when** the two weeks pass with follow-ups and daily ops in Connect, and the problems noted in #general are
    fixed. Then Phase 3 is complete.
