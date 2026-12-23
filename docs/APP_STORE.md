# JD Connect on the Apple App Store (started 2026-12-12)

Same pattern as `docs/MICROSOFT_STORE.md`: one step at a time, Amit approves each step, Amit presses Submit.
Click-by-click detail: `store/SUBMIT-STEPS.md` → Apple. Listing text: `docs/STORE_LISTING.md`.

**Status: submitted 2026-12-12, waiting for Apple. The section below is how things stood before the work started.**

## Where we were at the start (2026-12-12)
- **Account:** Testorithm Apple Developer team `YN5CZT6KW4` (contact@testorithm.com). Bundle id `in.jdconnect.app`.
- **App record already exists** in App Store Connect (builds up to 1.0.0 (5) went to TestFlight).
- **Latest build:** `builds/Connect-1.1.0-6.ipa` (built 2026-12-10, production update channel). Not yet confirmed
  uploaded to TestFlight.
- **Ready in the app:** delete my account, privacy manifest, permission texts, no prices / upgrade links,
  "Set up your company" / join with invite for new people (Apple reviewers try this), name "JD Connect".
- **Reviewer login exists:** `store.review@testorithm.com` in the "App Review" organisation (made for the Microsoft
  Store; password only Amit knows). Reuse it for Apple.

## Gaps before submitting
1. **Contact details are blank** on https://app.jdconnect.in/privacy and /support ("the company that runs your JD
   Connect workspace", no email). Apple needs a working support page with a way to contact you.
   → GitHub variables `LEGAL_ENTITY_NAME=JD Fusion`, `SUPPORT_EMAIL=support@jdfusion.in`, then Actions → Deploy.
2. **Store text is out of date:** still says "Connect" and "Your admin invites you". Needs the name "JD Connect" and
   the public sign-up / create-your-company wording.
3. **Screenshots are from 2026-11-25** (`store/screenshots/ios-6.9/`), before the name change and 1.1.0. Retake them
   on the 1.1.0 app with demo data.
4. **Google / Microsoft sign-in vs Apple rule 4.8:** the phone shows "Continue with Google / Microsoft" as soon as
   those keys are set. If they are on in the iPhone app, Apple requires "Sign in with Apple" too. Choose: hide them in
   the iPhone app (simplest) or add Sign in with Apple (new native build).

## Amit's answers (2026-12-12)
- Company / support contact: **JD Fusion**, **support@jdfusion.in** (privacy page, support page, App Store). Not Testorithm's
  details (Testorithm is only the developer account that publishes).
- Store name: **JD Connect — Team Chat & Leads** (name under the icon stays "JD Connect").
- Rule 4.8: **hide "Continue with Google / Microsoft" in the iPhone app** (email + password / email code only on iPhone).
  JS-only change → goes out over the air, no new build.
- Build **1.1.0 (6) is already on TestFlight**.
- Countries: not decided yet → default **all countries, free** unless Amit says otherwise.

## Steps
1. **Claude: listing ready** — rewrite the iOS listing text (name, subtitle, keywords, description, What's New,
   review notes) for the public; retake the 6.9" screenshots from 1.1.0 with demo data; re-check no prices in the app;
   hide Google / Microsoft sign-in on iPhone; set `LEGAL_ENTITY_NAME` / `SUPPORT_EMAIL` (with Amit's go-ahead).
   *Done 2026-12-12 in code (not yet live): listing text in `docs/STORE_LISTING.md`; 7 new screenshots in
   `store/screenshots/ios-6.9/`; no prices anywhere in the phone app or the pages it opens; Google / Microsoft hidden
   on iPhone (`apps/mobile/src/app/sign-in.tsx`). **Live 2026-12-12:** GitHub variables set, website deployed (f3b6483),
   privacy / terms / support / contact pages show JD Fusion + support@jdfusion.in; sign-in change sent over the air to
   the production channel (EAS update af9a8758).*
2. **Amit: details and decisions** — company name + support email (gap 1); store name (suggest
   "JD Connect — Team Chat & Leads"); gap 4 choice; confirm free, all countries (or India + US).
3. **Amit: TestFlight** — upload `Connect-1.1.0-6.ipa` with Transporter (skip if already there); office tests 1–2 days.
4. **Amit + Claude: the version page** — App Information, Pricing, App Privacy, screenshots, text, build, App Review
   Information (reviewer login). Amit signs in; Claude guides field by field.
   *Done 2026-12-12: App Information (name "JD Connect — Team Chat & Leads", subtitle, Business / Productivity, no
   third-party content, age rating 4+); price Free; available in 174 countries (China mainland left out — it needs an
   ICP filing); App Privacy published (9 data types, App Functionality only, linked, no tracking); version 1.1.0 page
   with text, 7 screenshots (6.3" set, `store/screenshots/ios-6.3/`, 1206 × 2622 — Apple now asks for this size),
   build 1.1.0 (6), review contact + notes, reviewer password (Amit), manual release.*
   *Lesson: App Store Connect ignores values set by script; type into fields. The first App Information Save only kept
   the age rating — check "Add for Review" errors and re-save.*
5. **Amit: Add for Review → Submit.** *Submitted 2026-12-12 — status "Waiting for Review".* Review usually 1–3 days. Then switch the App Store badge on
   (`apps/web/src/lib/site/config.ts` → APPS) and remove the reviewer login once all stores approve.

## Approved and live (2026-12-23)
1.1.0 (11): https://apps.apple.com/app/id6844761589 (checked in the India, US and UK stores).
