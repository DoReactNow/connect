# What's waiting on Amit

## Round 3 (built 2026-11-26 — lead access, QA fixes, platform dashboard) — NOT deployed yet
- **Go-ahead to deploy** to app.jdconnect.in (database change 0027 adds the lead access table; take the usual backup first).
- **Managers now see only their team's leads** (your answer). A manager in **no team** sees only their own leads + unassigned ones — on the demo data that's Fatima. Put each manager in their team (Settings → Teams & locations) or give them their own rule in Settings → Lead access.
- **Offices**: set each team's office and each person's office (profile) so "Location leads" and the Office filter work.
- **Platform dashboard** `/platform`: opens for the `SEED_OWNER_EMAIL` account already. To add someone else, set GitHub variable `PLATFORM_ADMIN_EMAILS` (comma-separated). Turn on two-step sign-in for that account.
- **Desktop 0.3.1** (security switches on): Mac copy in `builds/Connect-0.3.1-arm64.dmg` (unsigned, for your Mac). Windows / Linux get it when the desktop workflow runs after the push.
- **Phone**: no store update needed for this round (JS-only change pushed with `ota.sh` after the website deploy). The duplicate-package warning from expo-doctor gets fixed with phone build 1.1.0.

## Round 2 (built 2026-11-25 — Steps 1–5 of docs/COMPARE_SLACK_CLIQ.md)
Built and tested locally; see docs/DECISIONS.md R2-1…R2-11 for the defaults chosen (change any).
- **Keys (GitHub → Settings → Secrets):** `GIPHY_API_KEY` (GIF button stays hidden without it — free key at developers.giphy.com), `ANTHROPIC_API_KEY` (Translate + AI catch-up stay hidden without it).
- **SSO:** an identity provider app (Okta / Microsoft Entra / Google Workspace) — paste its metadata URL or issuer + client id/secret in Settings → Single sign-on. The email domain must be in the organisation's verified domains. Test in a private window before "Require SSO".
- **Signed desktop builds:** Apple Developer ID (Mac build + Mac auto-update) and a Windows code-signing certificate (no "Windows protected your PC" warning). Windows auto-update works unsigned once the desktop workflow has run once after publishing.
- **Phone build 1.1.0 (store update):** voice-message recording on the phone, "share into Connect" from other apps, and home-screen widgets need native code → a new store build. Everything else reached phones as an over-the-air update.
- **Hindi wording:** a native Hindi speaker should read through the app once (Settings → Appearance → Language). Admin settings pages, emails and push text are still English (R2-11).
- **Accent colours:** Rose looks like the red used for errors — swap it if you prefer.

## Earlier (Phases 4–6)

**App Store / Google Play (2026-11-25):** everything that needs you is in `store/PUBLISH-CHECKLIST.md` — server contact details (`LEGAL_ENTITY_NAME`, `SUPPORT_EMAIL`), the reviewer login, new phone builds, then the two store consoles.

Built on 2026-11-24. **Deployed to app.jdconnect.in on 2026-11-24** (Amit's go-ahead; migrations 0012–0014 applied,
pre-deploy database backup taken). Everything below needs Amit: a sign-in, an account, money, or a business decision.
Details are in `docs/PHASE4.md`, `docs/PHASE5.md` and `docs/PHASE6.md`.

## 1. ~~Go-ahead to deploy~~ — done 2026-11-24

## 2. ~~Phone push (Phase 4)~~ — done 2026-11-25
Apple push key (EAS, Testorithm) and Firebase project `Connect` (FCM V1 key uploaded to EAS; `apps/mobile/google-services.json`
in the app; Android rebuilt). Test push received on both phones. Keep the Firebase service-account key in `~/connect-keys`.
Still open from this section: back up `~/connect-keys`, store records (below).

### (original notes)
- **iPhone:** in `apps/mobile`, run `npx eas-cli@latest credentials` → iOS → Push Notifications key; sign in to the
  Testorithm Apple account yourself when asked.
- **Android:** create a free Firebase project (console.firebase.google.com, package `in.jdconnect.app`), download the
  FCM V1 service-account key, upload it in the same `eas credentials` menu → Android.
- Then I rebuild: `sh scripts/phone-ios.sh` (iPhone plugged in) and `sh scripts/android-apk.sh`, and send a test.
- **Back up `~/connect-keys`** (Android signing key — losing it means Android users must reinstall).
- Store records: App Store Connect + Play Console (`store/SUBMIT-STEPS.md`), reviewer account.

## 3. Settings to add in GitHub (Settings → Secrets and variables → Actions)
All optional; empty = the feature says "not set up".
- Secrets: `ANTHROPIC_API_KEY` (AI catch-up), `EXPO_ACCESS_TOKEN` (push security), `RAZORPAY_KEY_ID`,
  `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (test keys first).
- Variables: `LEGAL_ENTITY_NAME`, `SUPPORT_EMAIL` (Privacy/Support pages — the deploy rewrites the server's .env, so
  these must live in GitHub now), `BILLING_LEGAL_NAME`, `BILLING_GSTIN`, `BILLING_STATE`, `BILLING_ADDRESS`.

## 4. Decisions (defaults are built in; change any)
- **Phase 5:** manager dashboard shows the members of teams a manager manages; AI summaries off by default, never DMs;
  "needs you" rules; week starts Monday.
- **Phase 6 people:** anyone can create an organisation (max 5); template contents; invites last 7 days; no public join
  link; 2FA optional (admins can require it); roles table read-only; SSO later; add a QR code for 2FA setup?
- **Phase 6 billing:** prices (placeholders ₹0 / ₹79 / ₹149 per active person per month + GST in
  `packages/db/src/billing/plans.ts`); "active user" = signed in or posted that month; billing enforcement off;
  JD Fusion exempt; SAC code on invoices (ask your CA).
- **Desktop:** Electron chosen. Signing needs an Apple Developer ID certificate (Testorithm) and a Windows signing
  certificate; where to host update files.
- Which "Coming soon" integrations matter.

## 5. Not built (need the above or are later work)
UPI Autopay, public beta. (Phone Home/Activity tabs and the daily digest
were built in the UI steps, 2026-11-24; 2FA set-up on the phone and the QR code on 2026-11-25; online/away dots on the phone 2026-11-25.)

## 6. Sign-up test run (2026-11-25)
A brand-new company was walked through locally: sign-up → create organisation → invite → teammate joins → first
message → first task. All worked. Fixed on the way: sign-in page now tells newcomers they can set up a company;
welcome text no longer mentions leads; "Set up Connect for your team" page with Create as the main button; invite box
clears after sending and Continue becomes the main button; wizard steps start at the top on phones; the apps step no
longer says "Connect by JD Fusion"; invitees see only "Email me a code"; task examples no longer use JD-12 / Ravi.
