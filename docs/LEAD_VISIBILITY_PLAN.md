# Lead visibility — who sees which leads (built 26 Nov 2026, decision R3-1)

**Amit's ask:** "Complete control on who I want to show what. Once a lead lands, not everyone should see it. I should
control who can see it, with filters team-wise, location-wise, agent-wise."

## How it works today (checked in the code and by signing in as Karan and Priya)
- Only two levels: **"See all leads"** (owners, admins, managers, or a custom role with that permission) or
  **"only leads assigned to me"** (everyone else). Tested: Karan sees exactly his own 3 leads — that part is safe.
- A manager sees **every** lead in the company, not just their team's.
- The Leads inbox can filter only by view (open / unassigned / late / mine / won) and by website. The dashboard
  can filter only by website. **No team, location or agent filter anywhere.**
- **Gap found:** an API key with "leads:read" returns **all** leads with phone and email, whoever made the key.

## Proposed rules ("Lead access", Settings → Leads → Who can see leads)
Each person gets one access level (set per person, or on a custom role so a whole group gets it at once):

| Level | Sees |
|---|---|
| No access | Leads tab hidden |
| Own leads | Only leads assigned to them (today's default for agents) |
| Team leads | Leads assigned to anyone in the team(s) they belong to or manage |
| Location leads | Leads assigned to anyone working at their office location(s) |
| Custom | Any mix you tick: chosen teams, locations, websites, people |
| All leads | Everything (owners always) |

Plus three extra switches per level:
1. **Unassigned leads** — can they see (and grab) leads nobody has yet? (default: only people who can assign)
2. **Contact details** — show phone/email, or mask them (`+1 614 ••• ••87`) until the lead is theirs
3. **Export** — allowed to download a CSV of what they can see (default: admins only); every export is audit-logged

A "Preview as…" button shows exactly what a chosen person would see, so you can check before saving.

## Filters (Leads inbox, dashboard and export)
Team · Location · Agent · Website · Status · Customer's US state · Date range — each list only offers values the
viewer is allowed to see. Saved as the person's last choice.

## Enforced everywhere, not just on the screen
Inbox list and counts, lead page, phone app, ⌘K search, dashboard numbers, CSV export, new-lead and
missed-limit alerts (pushes only go to people allowed to see that lead), follow-up tasks, API keys (each key gets
its own lead access level), the Claude/ChatGPT connector, and the audit log ("Priya changed Karan's lead access").

## Amit's answers (26 Nov) → built
1. **Location** = the office / city a person works at (several offices, also several in one city). Set it in Settings → Teams & locations (a team's office, or a person's office on their profile). The customer's US state is a filter.
2. **Managers default to Team leads**; owners/admins can change it for the Manager role or for one manager.
3. **Reassigned away → the first agent stops seeing it at once.**

## Where it lives
- Rules: `packages/db/src/leads/access.ts` (table `lead_access_rules`, migration 0027), tests `packages/db/test/lead-access.test.ts`.
- Screen: Settings → Lead access (`apps/web/src/app/(app)/settings/lead-access/`), with "Preview as…" and an "Everyone at a glance" table.
- Filters: `apps/web/src/components/leads/lead-filters.tsx` on the Leads inbox and the Lead dashboard (also carried into the CSV download).
- Phone app: same rules through `/api/leads`; hidden numbers arrive empty, so Call / Text buttons don't show. No phone update needed.
- Not covered: lead follow-up **tasks** follow the task rules (they're in the private "Lead follow-ups" project, assigned to the lead's person).
