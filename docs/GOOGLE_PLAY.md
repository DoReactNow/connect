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
