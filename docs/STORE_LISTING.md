# Connect — App Store / Play Store listing (draft for Amit to review)

Publisher: **Testorithm** developer accounts (Apple team `YN5CZT6KW4`, Google Play). Bundle / package id:
`in.jdconnect.app`. Version 1.0.0 (build 1).

## Text

- **Name:** Connect — Team Chat & Leads
- **Subtitle (iOS, 30 chars):** Chat, tasks and leads at work
- **Short description (Play, 80 chars):** Team chat, tasks and customer leads in one app for your company.
- **Keywords (iOS):** team chat,tasks,leads,crm,work,messaging,sales,office,to-do
- **Category:** Business (secondary: Productivity)
- **Description:**

  Connect brings your team's chat, tasks and customer leads together.

  • Chat — channels, direct messages, threads, reactions, photos and files.
  • Leads — new enquiries from your websites arrive instantly with a reply timer; call with your phone or
    RingCentral, log the call, update the status.
  • Tasks — My tasks, quick add ("Call Sarah @Ravi tomorrow 10am"), swipe to finish, reviews and reminders in your
    own time zone.
  • Your workspace, your rules — office-network access, optional Face ID / fingerprint lock, light and dark mode.

  Connect is for organisations that use app.jdconnect.in. Your admin invites you.

## URLs

- Privacy policy: https://app.jdconnect.in/privacy
- Support: https://app.jdconnect.in/support
- Set `LEGAL_ENTITY_NAME` and `SUPPORT_EMAIL` in `/opt/connect-app/.env` first — the pages show them.

## App privacy answers (App Store Connect → App Privacy)

Data **linked to the user**, used only for **App functionality**, **not** used for tracking:
Name · Email address · Other user content (messages, files, tasks) · Photos (only those you attach) ·
Device ID (push token). No advertising data, no location, no contacts, no health, no payments.
The same list is in the app build (`app.json` → `ios.privacyManifests`).

Play Store **Data safety**: same list; data encrypted in transit (HTTPS); users can ask for deletion via their admin
or the support email.

## Review notes (Apple / Google need a way in)

Store reviewers must sign in. Before submitting, create a **reviewer account** in a small review organisation (not
JD Fusion's real data) with a password, and put it in the review notes:

> Sign in with email + password: `<reviewer email>` / `<password>`. Connect is a business app; accounts are created
> by an organisation admin (no public sign-up). The office-network rule is off for this organisation.

## Screenshots needed

iPhone 6.9" (1320 × 2868) and 6.5" — Chats, a conversation, Leads with the reply timer, a lead with Call, My tasks,
quick add, You (dark mode). Android phone (1080 × 1920+): same set. Take them from the demo data (no real customers).

## Still to do (needs Amit / the Testorithm accounts)

1. App Store Connect → My Apps → **+ New App** (bundle id `in.jdconnect.app`, name above).
2. Google Play Console → **Create app**; Play App Signing; upload key = the key in `~/connect-keys` (made 2026-11-24, back it up).
3. ~~Expo link~~ done 2026-11-24 (`@doreactnow/connect`, same as Mr Remind). Push keys still to add (`apps/mobile/README.md` → 6).
4. Reviewer account (above).

Step-by-step submission: `store/SUBMIT-STEPS.md`.
