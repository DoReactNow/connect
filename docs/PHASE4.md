# Phase 4 — Mobile apps: step checklist

Phone apps for Connect, built with Expo (React Native) as agreed in `docs/STACK.md`. The apps use the same server,
sign-in and data as app.jdconnect.in. Nothing new to host: phones talk to `app.jdconnect.in`.

**Done when:** sales staff can answer a lead from their phone within the reply limit (15 min).

**Screens (already designed):** `design/boards/M*.dc.html`. Covers chats (incl. Android), conversation, thread,
long-press menu, attachments, lead push, lead detail, tasks, task detail, quick add, status, You, home, activity,
lock screen, dark mode.

## Decisions needed (Amit)

1. **Stores**: Android first and iOS later (recommended), or both at the same time?
   - Android: Google Play developer account, US$25 once.
   - iOS: Apple Developer Program, US$99 a year, plus App Store review.
2. **How staff get the app at first**:
   - **Play Store "internal testing"** (recommended): a private store link for up to 100 people, normal installs and
     updates, no "unknown apps" warning.
   - Or a direct download (APK) link.
3. **Office-network (IP) rule on phones**: should the phone app follow the same Settings → Access rules?
   - **Same rules** (recommended): on mobile data a phone is outside the office. Exempt sales staff or roles who must
     answer leads from home in Settings → Access.
4. **"Call" on a lead**: open the phone's dialer (recommended, simplest), or open the RingCentral app?
5. **App lock**: should Connect ask for a fingerprint, face or PIN when it opens?
   - Recommended: each person can switch it on; admins can make it required.
6. **Store accounts**: the Play Console (and Apple) accounts must be created by you, in JD Fusion's name. I'll give
   step-by-step instructions; I can't create accounts or enter payment details.

## Steps

- [ ] **4.0 Phone sign-in + API**: email-code sign-in that keeps phones signed in (secure token on the device);
  the same IP rules and roles as the web; device registration for push.
- [ ] **4.1 App shell** (`apps/mobile`): Expo + navigation, Connect colours and type from `packages/tokens`,
  light/dark, org switcher, offline banner.
- [ ] **4.2 Push notifications** (Android FCM; Apple APNs when iOS starts): new lead (high priority, with
  **Open** / **Call**), DMs and mentions, task reminders. Notification health + the one-time
  "Allow background activity" step for Xiaomi / Oppo / Vivo phones.
- [ ] **4.3 Chats**: chat list, conversation, threads, long-press menu (reply, react, copy, pin, create task),
  attachments (camera, photos, files ≤ 2 MB), live updates.
- [ ] **4.4 Leads**: lead list (agents: their own leads), lead detail, reply timer, mark replied / log call,
  status, notes, follow-up date.
- [ ] **4.5 Tasks**: My tasks with swipe (done / tomorrow), task detail, quick add with the same `@ # ! +` chips.
- [ ] **4.6 You**: status (Available / Away), time zone, notification settings, app lock, sign out.
- [ ] **4.7 Android build**: internal build → Play internal testing → staff install.
- [ ] **4.8 iOS build** (if chosen in decision 1).
- [ ] **4.9 Pilot**: the night shift answers leads from their phones; check every timed lead got a reply in time.

## Testing

Demo data is in the local seed (`pnpm db:seed`). It never runs in production, and
`pnpm --filter @connect/db seed --remove-demo` deletes it. It covers every feature: leads in every state,
chats, a private channel, pins and reactions, teams and locations, people in IST / US Eastern / US Central, tasks in
every state, review, blocked-by, repeats, custom fields, automations, templates and lead follow-up tasks. Test
people (`@connect.test`, sign-in code printed in the terminal): Priya (admin), Ravi (manager), Ananya and Karan
(sales members), Neha (guest).
