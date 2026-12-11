# What's waiting on Amit

## After the full-platform QA (2026-12-10) — all fixes live (web e3e6ef7, desktop JD Connect 0.4.0, phone OTA ff727400)
- **Google / Microsoft sign-in:** create the keys → `docs/SOCIAL_SIGN_IN_SETUP.md` (≈20 min), then Actions → Deploy → Run workflow.
- **Microsoft Store:** GitHub variables `APPX_IDENTITY_NAME`, `APPX_PUBLISHER`, `APPX_PUBLISHER_DISPLAY_NAME` (Partner Center →
  Product identity) → the Store package builds in "Desktop app" runs (download "Store-package-…"). Reviewer login: ask Claude.
- **Privacy / support contact:** GitHub variables `LEGAL_ENTITY_NAME=JD Fusion`, `SUPPORT_EMAIL=support@jdfusion.in` (decided 2026-12-12; all stores require them).
- **Report (live 2026-12-12):** long-press a message → Report message (phone + website), or Report on a profile (phone). Owners/admins get a notification, support@jdfusion.in an email (once SMTP is set on the server). Phone: close and reopen the app twice to get the update.
- **App Store:** submitted 2026-12-12 (Waiting for Review). When Apple approves: press **Release This Version** (manual release), then Claude switches on the App Store badge on the website.
- **Google Play:** sent for review 2026-12-12; goes live automatically when approved (1–7 days). Then Claude switches on the
  Play badge. If rejected (most likely reason: no "Report" button for messages/users), paste Google's message. `docs/GOOGLE_PLAY.md`. If rejected: paste Apple's message to Claude. `docs/APP_STORE.md`.
- **Desktop update approval:** GitHub → Settings → Environments → `desktop-release` → add yourself as required reviewer.
- **Phone build 1.1.0 (6) — built 2026-12-10:** `builds/Connect-1.1.0-6.ipa` (upload with Transporter → TestFlight),
  `builds/Connect-1.1.0-6.apk` (office phones), `builds/Connect-1.1.0-6.aab` (Google Play). Over-the-air updates now need:
  `CHANNEL=production sh scripts/ota.sh "…"` (iPhone/Play 1.1.0), `sh scripts/ota.sh "…"` (APK 1.1.0) and
  `CONNECT_RUNTIME=1.0.0 sh scripts/ota.sh "…"` (phones still on 1.0.0).
- **Errors:** new owner-only page `/platform/errors` (website, phone, desktop and server errors).
- **Public website:** app.jdconnect.in now shows a public site to signed-out visitors (`/`, `/download`, `/security`,
  `/contact`). Phone apps show "coming soon" — switch them on in `apps/web/src/lib/site/config.ts` (APPS) when live.
- Decided not to do now: off-site backups, bigger file limit, night-shift quiet hours.

## Office trial (from 2026-11-26, about a month) — before the public launch
Decision: the whole office uses Connect for ~1 month first; the public launch (`docs/PUBLIC_LAUNCH.md`) comes after.
Built and live 2026-11-26 (late): unopened-lead highlight + "New for you", Leads filters redesign, delete channel/group,
first + last name required, Sign in / Sign up + Get started (one-click "Join your company"), work emails only,
delete user, office-lock fix for new staff, branded emails sent as "Connect" (decisions R3-8 … R3-11).
- **iPhone:** upload `builds/Connect-1.0.0-5.ipa` with Transporter (Testorithm account) → TestFlight (internal testers,
  or an external group with a public link — needs a reviewer login; Claude can add a "Create reviewer login" button).
- **Android:** share `builds/Connect-1.0.0-5.apk`. **Windows:** share `builds/Connect-Setup-0.3.5.exe` (updates itself).
- **Mac:** install `builds/Connect-0.3.5-arm64.dmg` by hand.
- **Microsoft Store (Windows):** waiting for Microsoft's company check; then reserve "JD Connect" (`docs/MICROSOFT_STORE.md`).
- **Store build 5 (2026-12-09):** the phone shows the name **JD Connect** (Apple refuses "Connect" alone, error 90129). invite links (`https://app.jdconnect.in/invite/…`) open the app. They only open the app
  once the website with the app-link files is live. If Google Play signs the app ("Play App Signing"), Claude must add Play's
  fingerprint to `assetlinks.json`.
- **Settings → Roles (2026-12-09):** admins can now tick or untick permissions for Manager, Member, Guest and custom roles
  (Owner and Admin always have everything). Every change goes in the audit log; the phone follows the same rules.
  Guests can never use tasks or create channels.
- Check Ed Roger (signed up before the new flow) is in Settings → Members; delete any organisation he created in `/platform`.


## Round 3 (2026-11-26) — all deployed and live
Lead access (R3-1), QA round 3 fixes, platform dashboard `/platform` (R3-2), desktop security switches (R3-3, desktop 0.3.5),
company email domains (R3-4: jdfusion.in + tagoreautoparts.com), desktop over-the-air updates (R3-5, Windows/Linux — tested,
0.3.3 → 0.3.4 updated itself), platform owner in every channel and protected (R3-6), office network lock (R3-7 — switched
**On** by Amit and tested with Kashish), delete organisation on `/platform`.
Still open from this round:
- Delete Kashish's two test organisations ("Testing", "kashish-industries") in `/platform` → company → Delete organisation.
- Managers in **no team** see only their own + unassigned leads — put each manager in their team (Settings → Teams & locations).
- Mac app: install `builds/Connect-0.3.5-arm64.dmg` by hand (Mac can't update itself until signed).
- Phone: duplicate-package warning (expo-doctor) to fix with phone build 1.1.0.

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
