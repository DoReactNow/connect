# JD Connect — App Store / Play Store listing (rewritten for the public launch 2026-12-12)

Publisher: **Testorithm** developer accounts (Apple team `YN5CZT6KW4`, Google Play). Company shown to users and on the
privacy / support pages: **JD Fusion**, **support@jdfusion.in**. Bundle / package id `in.jdconnect.app`.
Version **1.1.0 (6)** (already on TestFlight). Apple step by step: `docs/APP_STORE.md`.

## Text (character limits checked)

- **Name (30):** JD Connect — Team Chat & Leads
- **Subtitle (iOS, 30):** Chat, tasks and leads at work
- **Short description (Play, 80):** Team chat, tasks and customer leads in one app for your company.
- **Keywords (iOS, 100; words in the name are already searchable, no brand names):**
  messaging,tasks,to-do,crm,sales,office,work,business,projects,reminders,enquiries,collaboration
- **Promotional text (iOS, 170, can change without review):** Your team's chat, tasks and website enquiries in one
  place. Create your company in a minute, invite your team with a link, and never miss a new lead.
- **Category:** Business (secondary: Productivity)
- **Copyright:** © 2026 JD Fusion
- **Description:**

  JD Connect brings your team's chat, tasks and customer leads together in one app.

  CHAT
  • Channels, direct messages and group chats
  • Threads, reactions, mentions and polls
  • Share photos and files
  • Search everything, save messages, schedule a message for later

  TASKS
  • My Tasks, projects and due dates
  • Quick add: type "Call Sarah @Ravi tomorrow 10am" and it's done
  • Reviews, reminders and swipe to finish, in your own time zone

  LEADS
  • New enquiries from your websites arrive in seconds, with a reply timer
  • Call or text the customer, log the call and update the status
  • If nobody replies in time, the lead moves to the next person and the admin is told

  YOUR WORKSPACE, YOUR RULES
  • Create your company in a minute and invite your team with a link
  • Roles and permissions, and access only from your office network if you want it
  • Face ID lock, two-step sign-in, light and dark mode, English and Hindi

  Sign in with your work email: a password or a one-time code. No ads, no tracking.

- **What's New:** not asked for on the first App Store release. (Voice messages, widgets and share-into-JD Connect are
  NOT in build 1.1.0 (6) — don't mention them until a build has them.)

## URLs

- Privacy policy: https://app.jdconnect.in/privacy
- Support: https://app.jdconnect.in/support
- Marketing (optional): https://app.jdconnect.in
- The pages show `LEGAL_ENTITY_NAME` / `SUPPORT_EMAIL` (GitHub variables → Deploy): JD Fusion / support@jdfusion.in.

## App privacy answers (App Store Connect → App Privacy)

Data **linked to the user**, used only for **App functionality**, **not** used for tracking (as entered in App Store
Connect 2026-12-12): Name · Email address · Phone number · Emails or text messages (chat) · Photos or videos (only those
you attach) · Other user content (files, tasks, leads) · User ID · Device ID (push token) · Crash data (error reports
with the user id, `apps/mobile/src/lib/error-queue.ts`). No advertising data, no location, no contacts, no health, no
payments.
The app build's list (`app.json` → `ios.privacyManifests`) lacks crash data, user ID and messages — add them in the
next native build.

Play Store **Data safety**: same list; data encrypted in transit (HTTPS); users can ask for deletion via their admin
or the support email.

## Review notes (Apple / Google need a way in)

Reviewer login (already exists, made for the Microsoft Store): `store.review@testorithm.com` in the "App Review"
organisation (made-up people, chats, tasks and 2 leads; no JD Fusion data). Password: only Amit has it. Paste:

> JD Connect is a team chat, task and customer-lead app for businesses.
> Sign in with email + password: store.review@testorithm.com / <password>. This account is in a demo organisation
> ("App Review") with sample chats, tasks and leads. The office-network rule is off for it.
> New users can also tap "Email me a code" with a work email address (free addresses such as Gmail are not
> accepted), then create their own company in the app.
> Billing is not offered in the app. Account deletion: You → Delete my account.

Contact for App Review: Amit Srivastav, support@jdfusion.in, phone: <Amit's number>.

## Screenshots

iPhone 6.9" (1320 × 2868, no transparency), retaken 2026-12-12 from build 1.1.0 code with clean demo data (made-up
people, 555 phone numbers): `store/screenshots/ios-6.9/` 1-home, 2-chats, 3-conversation (#sales), 4-leads,
5-lead (reply timer), 6-tasks, 7-dark (#sales in dark mode). Apple scales the 6.9" set for smaller iPhones.
Android: `store/screenshots/android/` (older set — retake before the Play submission).

## Still to do

Apple: `docs/APP_STORE.md` (the app record and TestFlight already exist). Google Play: `store/SUBMIT-STEPS.md`.

Step-by-step submission: `store/SUBMIT-STEPS.md`.
