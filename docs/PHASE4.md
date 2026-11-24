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
- [x] **4.1 App shell** (`apps/mobile`): Expo SDK 58, tabs (Chats, Leads, Tasks, You), Connect colours from
  `packages/tokens`, light/dark, organisation switcher, offline banner, Connect bottom-sheet menus.
- [~] **4.2 Push notifications** — built: phone registration (`mobile_devices`), the worker sends through Expo's
  push service with the same quiet-hours rules, lead alerts as time-sensitive with **Open** / **Call** buttons,
  tapping a notification opens the lead / chat / task, Notification health in You, background-activity help on
  Android. **Needs the Testorithm Expo account once** (`apps/mobile/README.md` → 3) before phones receive push.
  Spec: (Android FCM; Apple APNs when iOS starts): new lead (high priority, with
  **Open** / **Call**), DMs and mentions, task reminders. Notification health + the one-time
  "Allow background activity" step for Xiaomi / Oppo / Vivo phones.
- [x] **4.3 Chats**: chat list, conversation, threads, long-press menu (reply, react, copy, pin, create task),
  attachments (camera, photos, files ≤ 2 MB), live updates.
- [x] **4.4 Leads**: lead list (agents: their own leads), lead detail, reply timer, mark replied / log call,
  status, notes, follow-up date.
- [x] **4.5 Tasks**: My tasks with swipe (done / tomorrow), task detail, quick add with the same `@ # ! +` chips.
- [x] **4.6 You**: status (Available / Away), time zone, notification settings, app lock, sign out.
- [~] **4.7 iPhone build**: runs in the iPhone simulator (tested). Install on Amit's iPhone with the Testorithm
  team — needs the iPhone connected to the Mac (`apps/mobile/README.md` → 2). Then TestFlight / App Store.
- [~] **4.8 Android build**: test APK built on this Mac (`builds/Connect-android-test.apk`, talks to
  app.jdconnect.in). Play Store build with Testorithm's upload key after testing.
- [ ] **4.9 Pilot** (after push works): the night shift answers leads from their phones for one week.
  - **Day 1:** every sales person installs the app (iPhone: TestFlight link; Android: the APK), signs in, allows
    notifications, and checks You → "Notifications on this phone" shows ✓. Xiaomi / Oppo / Vivo / Realme: follow the
    "Allow background activity" note under it.
  - **Each night:** a manager sends one test lead (or uses a real one) and checks the phone buzzes within a minute;
    every timed lead gets "I called" / "I texted" within 15 minutes (Leads → Late should stay at 0).
  - **Done when** a full week of night shifts has no lead missed because a phone didn't alert, and the problems
    noted in #general are fixed.

Built and tested 2026-11-24 in the iPhone simulator against the demo seed: sign-in, chats list (live), conversation
(live messages, reactions, long-press menu, threads, read state), leads (views, reply timer, I called / I texted,
status, history), My tasks (sections, swipe done / tomorrow, quick add with chips), task detail, You (status, time
zone, alerts, app lock switch), IP rules ("not available on this network" + recovery), dark mode. Server: `/api/m/rpc`
(whitelisted website actions), `/api/m/me`, `/api/m/devices`, `/api/leads`, `/api/leads/[id]`; admin setting
Settings → Access → Phone app lock.

**2026-11-24 (Amit's feedback):** app icon and splash now use the website logo (purple square, white C, peach dot);
password sign-in + "Forgot password" + "Set or change password" on web and phone (D12).

**Appearance (2026-11-24):** System / Light / Dark on the website (account menu + My profile) and the app (You →
Appearance). Saved to the account (`user_prefs.theme`, migration 0011), so it follows the person to every browser
and phone; "System" follows the device live.

**Store readiness (2026-11-24):** public `/privacy` and `/support` pages (web, linked from sign-in and the app's You
tab), iOS privacy manifest + "no special encryption" flag, version 1.0.0 / build 1, listing text and review notes in
`docs/STORE_LISTING.md`. Photos are shrunk to ≤1600 px JPEG before sending (phone photos are 2–5 MB HEIC).

## Where things stand (2026-11-24, end of session)

Live: web incl. password sign-in, theme, /privacy, /support. App on Amit's iPhone (release, Testorithm team
YN5CZT6KW4); Android test APK at `builds/Connect-android-test.apk` (not yet tried on a real Android phone).

**Push: Expo project linked (2026-11-24), same setup as Mr Remind.** The Expo project is `@doreactnow/connect`
(id `a9ce0016-c52e-4d29-a534-1718bcdf64fd`, `owner: doreactnow` in `apps/mobile/app.json`), under Amit's own Expo
account like Mr Remind. The Testorithm team (YN5CZT6KW4) is used only for Apple signing and the store accounts, so no
Testorithm Expo account is needed. Next (one step at a time, as agreed with Amit):
2. ✅ (2026-11-24) Mr Remind-style scripts in `apps/mobile/scripts/` (`phone-ios.sh`, `android-apk.sh [aab]`,
   `ios-store.sh`, `ota.sh`), Android release key in `~/connect-keys` (outside the repo, added by
   `plugins/withAndroidSigning.js`; back the folder up), EAS Update (channel "preview", runtime = app version).
   First signed APK: `builds/Connect-1.0.0-1.apk`. The older `Connect-android-test.apk` used the debug key, so a phone
   that has it must uninstall it once before installing the new one.
3. Push keys in the Expo project: iOS APNs key (`eas credentials`, Amit signs in to Apple himself); Android FCM V1
   key (needs a Firebase project; Mr Remind never needed this because it has no server push).
4. Rebuild + reinstall the iPhone app, rebuild the APK, send a test notification.
5. ✅ `store/SUBMIT-STEPS.md` (like `../reminder_app/store`); build files go to `builds/`.
Also waiting on Amit: company name + support email for /privacy and /support (`LEGAL_ENTITY_NAME`,
`SUPPORT_EMAIL` as GitHub variables — the deploy rewrites the server .env, see docs/NEEDS_AMIT.md); App Store Connect + Play Console app records (docs/STORE_LISTING.md).

Lessons: simulator taps — sheet items sit lower than they look (Photo library ≈ y 702 of 874); the React Native
DevTools window pauses the dev app (close it); test risky UI in a Release simulator build. Menus are the
`app/sheet.tsx` stack screen — don't go back to RN `<Modal>` or per-screen `statusBarStyle`.

## Testing

Demo data is in the local seed (`pnpm db:seed`). It never runs in production, and
`pnpm --filter @connect/db seed --remove-demo` deletes it. It covers every feature: leads in every state,
chats, a private channel, pins and reactions, teams and locations, people in IST / US Eastern / US Central, tasks in
every state, review, blocked-by, repeats, custom fields, automations, templates and lead follow-up tasks. Test
people (`@connect.test`, sign-in code printed in the terminal): Priya (admin), Ravi (manager), Ananya and Karan
(sales members), Neha (guest).
