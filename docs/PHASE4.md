# Phase 4 — Mobile apps: step checklist

Phone apps for Connect, built with Expo (React Native) as agreed in `docs/STACK.md`. The apps use the same server,
sign-in and data as app.jdconnect.in. Nothing new to host: phones talk to `app.jdconnect.in`.

**Done when:** sales staff can answer a lead from their phone within the reply limit (15 min).

**Screens (already designed):** `design/boards/M*.dc.html`. Covers chats (incl. Android), conversation, thread,
long-press menu, attachments, lead push, lead detail, tasks, task detail, quick add, status, You, home, activity,
lock screen, dark mode.

## Decisions (Amit, 2026-11-24)

1. **iPhone first, then Android.** Both apps are published under the **Testorithm** developer accounts
   (Apple Developer + Google Play).
2. **Testing before the stores**: install the iPhone app on Amit's iPhone directly, and an **APK** file for testing on
   a colleague's Android phone. Store submission comes after that testing.
3. **Office-network (IP) rule**: phones follow exactly the same Settings → Access rules as the web (mobile data =
   outside the office). People who must work from home are exempted there.
4. **Call**: the Call button offers the calling apps on the phone — RingCentral if it's installed, the normal dialer,
   or any other calling app — and lets the person choose when there's more than one.
5. **App lock** (fingerprint / face / PIN): optional — each person can switch it on. It is not required; admins
   control it in settings (allow it, or switch it off for the organisation).
6. **Accounts**: Testorithm's existing Apple and Google developer accounts. No new accounts needed.

## Steps

- [x] **4.0 Phone sign-in + API**: email-code sign-in that keeps phones signed in (session in the phone's secure
  storage); the same IP rules and roles as the web ("not available on this network" screen). Device registration
  for push moves to 4.2.
- [~] **4.1 App shell** (`apps/mobile`): Expo SDK 58, tabs (Chats, Leads, Tasks, You), Connect colours from
  `packages/tokens`, light/dark — done and tested in the iPhone simulator. Still to add: org switcher, offline banner.
- [ ] **4.2 Push notifications** (Android FCM; Apple APNs when iOS starts): new lead (high priority, with
  **Open** / **Call**), DMs and mentions, task reminders. Notification health + the one-time
  "Allow background activity" step for Xiaomi / Oppo / Vivo phones.
- [ ] **4.3 Chats**: chat list, conversation, threads, long-press menu (reply, react, copy, pin, create task),
  attachments (camera, photos, files ≤ 2 MB), live updates.
- [ ] **4.4 Leads**: lead list (agents: their own leads), lead detail, reply timer, mark replied / log call,
  status, notes, follow-up date.
- [ ] **4.5 Tasks**: My tasks with swipe (done / tomorrow), task detail, quick add with the same `@ # ! +` chips.
- [ ] **4.6 You**: status (Available / Away), time zone, notification settings, app lock, sign out.
- [ ] **4.7 iPhone build**: install on Amit's iPhone (Testorithm team), then TestFlight / App Store.
- [ ] **4.8 Android build**: APK for testing on a colleague's phone, then Play Store.
- [ ] **4.9 Pilot**: the night shift answers leads from their phones; check every timed lead got a reply in time.

## Testing

Demo data is in the local seed (`pnpm db:seed`). It never runs in production, and
`pnpm --filter @connect/db seed --remove-demo` deletes it. It covers every feature: leads in every state,
chats, a private channel, pins and reactions, teams and locations, people in IST / US Eastern / US Central, tasks in
every state, review, blocked-by, repeats, custom fields, automations, templates and lead follow-up tasks. Test
people (`@connect.test`, sign-in code printed in the terminal): Priya (admin), Ravi (manager), Ananya and Karan
(sales members), Neha (guest).
