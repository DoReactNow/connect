# Phase 6 — Ready for other companies: step checklist

Let an outside company sign up, invite its people and run Connect safely without help from us.

**Done when:** the first outside company completes signup → first message without help.

## Part A — Onboarding, members and security

Built 2026-11-24 on branch `worktree-agent-aadf5db98b4115df5`. Migration **0013_people_security** (one file).
Nothing is deployed. JD Fusion's existing behaviour is unchanged unless an admin switches something on.

### Decisions defaulted (Amit to confirm)

1. **Anyone signed in can create an organisation** (from "No organisation yet" or the org switcher → "Create
   organisation"); they become its owner. Limit: 5 owned organisations per person. *Amit to confirm.*
2. **Templates** (from the OrgWizard2 board): Sales, Support, Engineering, HR, General, Start empty. Every template
   gets #general; template channels are *default* channels (everyone who joins is added), projects are visible to the
   whole organisation. *Amit to confirm the contents.*
3. **Invites** last **7 days**; "Resend" gives a fresh 7 days. Inviting the same email again refreshes the pending
   invite instead of making a second one. Only owners can invite owners. *Amit to confirm.*
4. **Accepting an invite** needs no password: the invitee signs in with an email code (or Google/Microsoft) as the
   invited email, then presses Accept. A different email gets "this invite is for …". (Matches D12 — no password
   sign-up.)
5. **No shareable "join link"** (jdconnect.in/join/…) yet — only per-person invites, because a public link lets
   anyone in. Company-domain auto-join (organization_domains) still works. *Amit to confirm.*
6. **Two-step sign-in (2FA) is optional by default.** Authenticator app (TOTP) + 10 backup codes. An admin can
   require it for the organisation (they must have it on themselves first). It is asked after a **password** or
   **email code** sign-in; **Google / Microsoft** sign-ins rely on that provider's own 2-step check. "Don't ask again
   on this device" lasts 30 days. Passkeys/SMS not offered. *Amit to confirm.*
7. **Deactivate vs remove**: deactivate = can't open the organisation, gets no new leads, messages/tasks/settings
   stay, can be reactivated. Remove = membership, teams and channel memberships deleted (past messages and tasks stay);
   to come back they need a new invite. An organisation always keeps one active owner; admins can't change owners;
   nobody changes their own role/access.
8. **Roles matrix is read-only** — generated from `PERMISSIONS` in `packages/db/src/roles.ts`, which describes the
   checks already in the code. Per-org toggles would mean every check reads a table first, so it's left for later
   (plus "custom roles" and the board's "Client" role). The one org-adjustable rule today is "who can create
   channels" (Settings → Chat). *Amit to confirm.*
9. **SSO (SAML/OIDC)** — later, not in v1 (the Security board's SSO section is not built). *Amit to decide (BUILD_PLAN
   "You decide").*
10. **Audit log** keeps everything (no deletion; the board says 1 year — no clean-up job yet). Export = CSV, up to
    10,000 rows, same filters as the page; the export itself is logged.
11. **Logo** is stored in the organisation row as a small image (PNG/JPG/WebP, ≤ 200 KB) — no file storage needed.
12. **"Get the apps" step**: web + "phone app once listed" + "desktop coming soon" (no store links/QR yet; desktop is
    Part C).

### Checklist

- [x] **A.1 Data**: `members.deactivated_at/by`, `members.last_active_at`; invite fields (name, team, last sent, send
  count, accepted at/by); `two_factors` table + `users.two_factor_enabled`; `org_settings.require_2fa`; audit index.
  Core in `packages/db/src/people/` (invites, members, create org, CSV) — permission checks live there too.
- [x] **A.2 Create-organisation wizard** (`/create-organisation`, OrgWizard 1–4): your name (if missing), logo, name,
  address (slug, live "Available" check, reserved words blocked), team size, industry → template → invite (emails or
  CSV, or skip) → get the apps → "Go to Connect" opens the new #general.
- [x] **A.3 Invites**: Settings → Members → Invite people (many emails, role, optional team, typo hint
  "gmial.com → gmail.com"); pending list with Copy link / Resend / Revoke; expired shown in red. Email with an
  "Accept invite" button (dev: printed in the terminal as `INVITE LINK: …`). `/invite/<id>` page handles signed out,
  wrong email, expired, revoked, already used. Sign-in now returns to the invite (`?next=`). Accepted people join
  with the invite's role, team, the CSV name, and the default channels. `/no-organisation` lists pending invites.
- [x] **A.4 CSV import** (Members → Import CSV, also in the wizard): name, email, role, team (header names like
  "Full name", "Department" work; `,` `;` or tab). Preview shows every row with errors (bad/duplicate email, already a
  member, unknown role, owner by non-owner) and warnings (typo, already invited, unknown team). Only clean rows are
  invited; max 500 rows / 500 KB. Template download.
- [x] **A.5 Members admin** (SetMembers): search; filter by role, team, status (active / not seen 7+ days /
  deactivated); change role inline; details panel — Reset 2FA, Sign out of all devices, Deactivate/Reactivate, Remove;
  last active (updated at most every 5 min on web and phone); "N members · M active this month"; Export CSV.
  Deactivated people are left out of task and lead pickers and the leads round-robin; they see "Your access is
  switched off" and the phone API answers 403.
- [x] **A.6 Roles & permissions** (SetRoles): role cards with counts + read-only matrix (see decision 8).
- [x] **A.7 Security** (SetSecurity) — for everyone: set up / turn off 2FA, new backup codes, list of signed-in
  devices with "Sign out" each and "Sign out all other devices". Admins: "Require 2FA for everyone" (shows how many
  haven't set it up). When required, people without 2FA are sent to `/setup-2fa` until they do.
- [x] **A.8 Audit log** (Settings → Audit log): filters who / action type / last 24 h…1 year, plain-language
  actions, target, IP, time; CSV export. New audit entries: invite.created/resent/revoked, member.joined (invite),
  member.role_changed/deactivated/reactivated/removed/signed_out, members.csv_imported, security.2fa_enabled/disabled/
  reset/required/optional, security.audit_exported, auth.session_revoked/other_sessions_revoked, org.created, plus the
  previously silent org.team_deleted, org.location_deleted, access.ip_rule_toggled.
- [x] **A.9 Phone app**: sign-in handles the 2FA step (authenticator code or backup code) after password, email code
  or "forgot password". If the organisation requires 2FA and the person hasn't set it up, the phone API answers
  403 "set it up at Settings → Security on the web" (setting up 2FA is web-only for now). *Typechecked only — not
  tried on a phone.*
- [x] **A.10 Demo seed**: 2 pending invites (sneha, vikram), 1 expired (meera), a deactivated "Old Contractor",
  last-active times, a few audit entries. `--remove-demo` also removes the demo invites.

### What was tested

- `pnpm typecheck` (all 6 packages), `pnpm --filter @connect/db test` (15, incl. new `csv.test.ts`: CSV parsing,
  validation, roles matrix) and `test:db` (26, incl. new `people.test.ts`: invite role/expiry/resend/revoke/wrong
  email/duplicates, accept → role + team + name + default channels, non-admins can't invite or manage, admins can't
  touch owners, last owner protected, deactivate/reactivate/remove, create org from a template, slug rules).
- Web app on port 3106 against `connect_p6a`:
  - as **priya** (admin): Members (7 people incl. deactivated, 3 invites incl. expired), Roles, Security, Audit log,
    CSV export — all load; invited `newhire@connect.test` from the UI.
  - as **ananya** (member): Members / Roles / Audit log redirect to My profile; audit export → 403; Security shows only
    her own 2FA and devices.
  - invite flow in the browser: link while signed in as someone else → "this invite is for …" → sign out → "Continue as
    newhire" → email code → back on the invite → Accept → name → in JD Fusion.
  - wizard: newhire created "Acme Test Traders" with the Sales template → skipped invites → landed in #general.
  - 2FA: set up with an authenticator code → backup codes shown; signed out; email-code sign-in → asked for the
    authenticator code (no session until then) → signed in.
  - require 2FA (switched on in the DB for the test): ananya → `/setup-2fa`; phone API → 403 `2fa_required`.
  - deactivated "Old Contractor": web → "Your access is switched off"; phone API → 403.

### What's left / notes

- **QR code** for 2FA set-up: not shown (no QR library in the project); people type the setup key or tap "Open in
  authenticator app" on the phone. Adding a small QR package is a 10-minute job — *Amit to confirm adding it.*
- 2FA can't be *set up* in the phone app (only entered at sign-in).
- The org switcher lists organisations where you're deactivated (choosing one falls back to an active one).
- Not built from the boards: SSO, session timeout / "stay signed in" policy, file-download rules, "Remind them"
  (2FA nag), Department / Reports-to in Members (we use Teams), custom/Client roles, bulk select actions.
- Billing / "only pay for active people" (Part B) is not wired to "last active" yet — the column is there for it.
- Merge note: migration is numbered 0013 (others use 0012 and 0014); the journal entry is `idx 13`.
