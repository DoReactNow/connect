# JD Connect on Google Play (started 2026-12-12)

Same pattern as `docs/APP_STORE.md`: one step at a time, Amit approves each step and presses "Send for review".
Listing text and privacy answers: `docs/STORE_LISTING.md` (same decisions as the App Store: JD Fusion /
support@jdfusion.in, name "JD Connect — Team Chat & Leads", free).

## Where we are (checked 2026-12-12)
- **Account:** Testorithm Google Play developer account (organisation → no 14-day closed test needed).
- **Build:** `builds/Connect-1.1.0-6.aab` (versionCode 6, production update channel), signed with the upload key
  in `~/connect-keys` (alias CONNECT). Back that folder up before the first upload.
- **App links:** `apps/web/src/app/.well-known/assetlinks.json/route.ts` has only our upload key. With Play App Signing
  Google re-signs the app, so Play's app-signing SHA-256 must be added there (website deploy), or invite links won't
  open the app for Play installs.
- **Ready in the app:** delete my account (+ public page https://app.jdconnect.in/delete-account), privacy / terms /
  support pages with JD Fusion contact, unused permissions blocked, no prices.
- **Reviewer login:** `store.review@testorithm.com` ("App Review" organisation), password only Amit knows.

## Amit's answers (2026-12-12)
- **Straight to production** (no internal-test round: the office already runs 1.1.0 (6) as an APK).
- **All countries**, free.
- Feature graphic: **logo + tagline on the brand purple, with a phone screenshot** on the right.
- `~/connect-keys` is **backed up**.

## Gaps
1. ~~Screenshots~~ retaken 2026-12-12.
2. ~~Feature graphic and 512 icon~~ made 2026-12-12 (`store/play/`).
3. ~~Play Console app record~~ created 2026-12-12 (app id 4973732090472679731, Testorithm organisation account).

## Play listing (ready, checked against Google's limits)
- **App name (30):** JD Connect — Team Chat & Leads (30)
- **Short description (80):** Team chat, tasks and customer leads in one app for your company. (64)
- **Full description (4000):** the description in `docs/STORE_LISTING.md` (about 1,000 characters).
- **App icon:** `store/play/icon-512.png` (512 × 512). **Feature graphic:** `store/play/feature-graphic.png` (1024 × 500).
- **Phone screenshots:** `store/screenshots/android/` 1–7 (1080 × 1920, 9:16 — Play now requires exactly 16:9 or 9:16; taken 2026-12-12 on the
  emulator with the screen set to 1080 × 1920 and a clean status bar).
- **Category:** Business. **Contact:** support@jdfusion.in, website https://app.jdconnect.in.
- **Privacy policy:** https://app.jdconnect.in/privacy. **Delete account URL:** https://app.jdconnect.in/delete-account.

## Steps
1. **Claude: assets** — new phone screenshots from the clean demo data, feature graphic, 512 icon, Play text
   (title 30, short description 80, full description 4000). *Done 2026-12-12.*
2. **Amit + Claude: Play Console setup** — create the app (if needed), then "App content": privacy policy, app access
   (reviewer login), ads (none), content rating, target audience (18+), data safety, other declarations.
   *Done 2026-12-12 ("You're all caught up"): privacy policy; no ads; app access = reviewer login (password typed by
   Amit); target 18+; no advertising ID (the build has no AD_ID permission); not government / financial / health;
   trader = yes + terms https://app.jdconnect.in/terms; content rating = Communication app, users can block, admins can
   delete messages, no report button, invite-only → Everyone (ESRB) / 12+ elsewhere (IARC terms ticked by Amit);
   data safety = Name, Email, User IDs, Phone (optional), in-app messages, Photos (optional), Files (optional), Crash
   logs (analytics), Device ID — collected, not shared, encrypted in transit, delete-account URL.*
   *Correction 2026-12-12: JD Connect has NO "block a person" feature (the "Blocked" screen is the office-network lock),
   so the content-rating answer "users can be blocked" must be changed to No (Amit chose Report only, no Block).*
   *Report added 2026-12-12 (commit "Report a message or a person"): phone (message menu + profile) and website (message
   menu); owners/admins notified, support@jdfusion.in emailed; table content_reports (migration 0035).*
   *Block a person built 2026-12-13 (R3-12). When Android users have it, change the content-rating answer "users can be
   blocked" to Yes.*
3. **Amit + Claude: store listing** — text, icon, feature graphic, screenshots, category Business, contact details.
   *Done 2026-12-12 ("Ready to send for review"): Business; support@jdfusion.in, https://app.jdconnect.in; text from
   above; icon, feature graphic and 7 phone screenshots uploaded by Amit; AI asset declaration = "Don't label".*
4. **Amit + Claude: release** — Production release with the `.aab` (accept Play App Signing), all countries, release
   notes; then add Play's signing fingerprint to `assetlinks.json` (website deploy, before approval if possible).
   *2026-12-12: all 178 countries; release "6 (1.1.0)" with the `.aab` (Play App Signing on, target SDK 36) and release
   notes, saved as draft. Play's app-signing SHA-256 A2:BE:39:…:8A:15 added to assetlinks.json (needs a website deploy).*
5. **Amit: Send for review.** *Sent 2026-12-12 — "Changes in review" (production 6 (1.1.0), 178 countries, listing,
   app content). Live on approval (managed publishing off).* First review usually 1–7 days.

## Round 2 — checked against Google Play policy (2026-12-21)

Build 6 (built 2026-12-10, in review since 2026-12-12) is **older than** Report (12-12), Block (12-13), the Terms line on
sign-in, the connection / blank-screen fixes (builds 9–11 on iPhone) and the push-loop fix. Google's User Generated Content
policy (answer 9876937) requires all of these:

| Google rule | Build 6 | Current code |
|---|---|---|
| Users accept terms that define objectionable content **before** posting | missing | sign-in line + Terms (zero tolerance) |
| In-app **report** of content and users | missing | yes |
| In-app **block** of users (needed because of direct messages) | missing | yes |
| Act on reports / moderation | — | filter + 24-hour review in Terms |
| Account deletion in the app + web link | yes | yes |
| Privacy policy in listing and in app, with retention and deletion | yes | yes (deletion wording added) |
| Reviewer login that doesn't expire and needs no emailed code | yes (password) | yes |
| Content rating answers match the app | **wrong now** ("no report", "can't block") | change both to Yes |

Permissions in build 6 are fine (no photo-library, location or microphone access; target SDK 36).

### Plan
1. Amit: say what Play Console shows for release 6 (still in review / rejected / live).
2. Claude: Android **build 7** (versionCode 7) from the current code; test on the emulator: Terms line, chat on a bad
   connection, report, block, delete account, photos, notifications.
3. Amit + Claude: Play Console → new production release with 7 (replaces 6), release notes; App content → Content rating:
   report = Yes, block = Yes; check Data safety still matches. Amit presses Send for review.

### Rejected 2026-12-19 — Impersonation policy (seen in Play Console 2026-12-21)
Only issue in Policy status: "Your app's store listing ... appears to use copyrighted or proprietary assets ... from a
third-party without permission". Evidence: **app name** "JD Connect — Team Chat & Leads" and the **app icon**.
Fix offered by Google: appeal with signed proof of permission (agreement / authorisation letter signed by both
parties; screenshots and emails not accepted), 5–8 days.
Likely reason: on Google Play "JD" is a big Indian brand (Just Dial Ltd.: "JD - Search, Shop, Travel, B2B", "JD Lite",
"Jd Omni") and also JD Sports; our app is published by the developer account **Testorithm**, so nothing ties "JD" to us.

### Fix chosen (Amit 2026-12-21): rename on Android
- Play listing name **"Connect — Team Chat & Leads"** (27 characters). Android app shows **"Connect"** everywhere
  (under the icon: plugin `withDisplayName.js`; in the app: `src/lib/brand.ts` replaces "JD Connect" in all texts).
  iPhone and the website stay "JD Connect". Privacy, Terms and Delete-account pages name the Play listing.
- **Build 7** (versionCode 7) has the new name plus Report, Block, Terms on sign-in, filter and all fixes since build 6.

### Play Console steps (Amit)
1. **Grow users → Store presence → Main store listing**
   - App name: `Connect — Team Chat & Leads`
   - Short description: `Team chat, tasks and customer leads in one app for your company.`
   - Full description: the text below. Save.
2. **Test and release → Production → Create new release** → upload `builds/Connect-1.1.0-7.aab` (it replaces 6),
   release name `7 (1.1.0)`, release notes below → Next → Save.
3. **Policy → App content → Content rating → Edit**: users can **report** content and people = **Yes**; users can
   **block** others = **Yes** (everything else unchanged). Save, check the new rating.
4. **App content → Data safety**: unchanged (it already lists messages, photos, files, name, email, phone, IDs, crash logs).
5. **Publishing overview → Send for review.** In the box for the reviewer, paste the note below.

**Full description:**
```text
Connect brings your team's chat, tasks and customer leads together in one app.

CHAT
• Channels, direct messages and group chats
• Threads, reactions, mentions and polls
• Share photos and files
• Search everything, save messages, schedule a message for later

TASKS
• My Tasks, projects and due dates
• Quick add: type "Call Sarah @Ravi tomorrow 10am" and it's done
• Reviews, reminders and swipe to finish, in your own time zone

LEADS (optional, switch on in Settings)
• Connect your website's enquiry form and new enquiries arrive in seconds, with a reply timer
• Call or text the customer, log the call and update the status
• If nobody replies in time, the lead moves to the next person and the admin is told

YOUR WORKSPACE, YOUR RULES
• Create your company in a minute and invite your team with a link
• Roles and permissions, and access only from your office network if you want it
• Fingerprint lock, two-step sign-in, light and dark mode, English and Hindi

SAFE FOR WORK
• Offensive words are filtered automatically
• Report a message or a person, and block anyone

Free. Sign in with your work email: a password or a one-time code. No ads, no tracking.
```

**Release notes (en-US):**
```text
New name on Google Play: Connect. Report and block people, offensive-word filter, Terms on the sign-in screen, faster and more reliable loading on weak connections, and many fixes.
```

**Note for the reviewer (Send for review box):**
```text
Fix for the Impersonation policy rejection of 19 Dec 2026: the app is now called "Connect — Team Chat & Leads" on Google Play and "Connect" inside the app, with no third-party names or logos. The icon is our own design (a "C" with a dot). Version 7 also adds reporting and blocking of users and an offensive-word filter (User Generated Content policy). Demo login is in App access.
```

### Done in Play Console (2026-12-22, by Claude in the browser; nothing sent for review)
- Production release **7 (1.1.0)** with release notes, build 6 not included, 100% roll-out — saved to Publishing overview.
- Store listing: name "Connect — Team Chat & Leads", new description (no "JD"), new feature graphic
  `store/play/feature-graphic-connect.png` (the old one said "JD Connect"); AI asset declaration "Don't label" — saved.
- Content rating: new questionnaire (Communication; location No; digital goods No; block Yes; report Yes; chat
  moderation Yes; invited only Yes) → Everyone / 12+ as before. IARC terms ticked by Amit. Saved.
- Website legal pages naming the Play listing are live (commit b1fa948, deploy needed 3 tries: GitHub → VPS SSH timeouts).
- **Left for Amit:** Publishing overview → "Send 12 changes for review" (after the quick checks finish), with the reviewer
  note above.

### Approved: live on Google Play (Amit, 2026-12-22)
https://play.google.com/store/apps/details?id=in.jdconnect.app — the website cards link to it.
