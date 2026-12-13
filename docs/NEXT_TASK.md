# START HERE (saved 2026-12-13): store launch, waiting on Apple and Google

| Platform | Status |
|---|---|
| Web | Live |
| Windows | Live: Microsoft Store + installer (0.4.0) |
| Mac | Live 2026-12-12: signed + notarised 0.4.0, Apple Silicon + Intel, app.jdconnect.in/download#mac (`docs/MAC_APP.md`) |
| iPhone | 1.1.0 (6) submitted 2026-12-12. **2026-12-13: Apple asked for more information — see `docs/APPLE_REPLY_2026-12-13.md` (both fixes built and tested locally, not published; then build 7, recording, reply).** Manual release: Amit presses "Release This Version" (`docs/APP_STORE.md`) |
| Android | 6 (1.1.0) sent for review 2026-12-12, goes live by itself when approved (`docs/GOOGLE_PLAY.md`) |

**When a store answers**
- Approved: in `apps/web/src/lib/site/config.ts` (APPS) set `iphone` / `android` to `live: true` + store link, and change the
  "iPhone and Android soon" wording (download page, landing page, company sign-up wizard `create-organisation/wizard.tsx`).
  Ask Amit before deploying. Apple app id 6844761589.
- Rejected: Amit pastes the message. Block a person was added 2026-12-13 (R3-12), not published yet.
- After both approve: remove the reviewer login `store.review@testorithm.com` (`db/review-account.js --remove`).

**Still open**
- Amit: move `DeveloperID.p12` and `AuthKey_294C39CLQA.p8` out of Downloads into a password manager.
- Amit: make sure the mailbox support@jdfusion.in exists and is read (privacy page, stores and reports all point to it).
- App Store Connect → Pricing and Availability → switch off "iPhone and iPad Apps on Apple Silicon Macs", so Mac users get the
  real Mac app (suggested, not done).
- Next desktop version: check that the Mac app updates itself from 0.4.0 (not proved yet). Intel Mac never opened for real.
- Next native phone build: add crash data, user ID and messages to `app.json` → `ios.privacyManifests`.
- Mac App Store: optional, decided not now.

**Good to know**
- Every push to `main` deploys the website; changes in `apps/desktop/**` also build and publish the desktop apps.
- Phone updates: `CHANNEL=production sh scripts/ota.sh "…"` (stores) and `sh scripts/ota.sh "…"` (office APK).
- Clean demo data for screenshots: local database `connect_shots` (Docker `connect-db-1`).

# Now: office trial (2026-11-26 → about 2026-12-26), then the public launch

Amit (2026-11-26): "I want all my office to use this app for 1 month or so and then we will make it live for everyone else."
Office builds: iPhone 1.1.0 (6) on TestFlight, Android `builds/Connect-1.1.0-6.apk`, Windows and Mac from app.jdconnect.in/download.
Fix what the office reports one step at a time; phone JS changes go out with `ota.sh`. The public-launch plan below
and in `docs/PUBLIC_LAUNCH.md` was started early: Amit submitted to the stores on 2026-12-12, during the trial.

# Later: make Connect public on Android, iOS and Windows

Amit: "we'll work on making the app live for public on android, ios and windows tomorrow."
Start with `store/PUBLISH-CHECKLIST.md` and `store/SUBMIT-STEPS.md`, then `docs/NEEDS_AMIT.md`.
- **Android / iOS:** new store builds (1.1.0: share-into-Connect, widgets, voice recording; fix the expo-doctor
  duplicate packages first), store listings, reviewer login, privacy/support pages (`LEGAL_ENTITY_NAME`, `SUPPORT_EMAIL`
  GitHub variables), Play Console + App Store Connect (Amit signs in himself).
- **Windows:** code-signing certificate (removes "Windows protected your PC"), public download page for the installer
  (`https://app.jdconnect.in/desktop/updates/` already serves the latest), Microsoft Store optional.
- **Public sign-up:** check sign-up → create organisation flow, billing switch, office network lock stays per-organisation.
- One step at a time; ask before publishing anything to a store.

---

# Done 2026-11-26: desktop notifications as real Mac / Windows banners (desktop 0.3.5)


## Desktop notifications must appear like any other Mac / Windows app

**What Amit saw (Mac app, screenshot):** "Send test notification" shows the notification as a small box inside the
Connect window (bottom right). It should appear as a real system notification in the top-right corner of the Mac
(Notification Centre banner) — and the Windows equivalent (bottom-right Action Center toast) — like Slack, Cliq,
WhatsApp etc.

**Likely cause (found, not fixed yet):**
- `apps/desktop/src/main.ts:862` — the desktop app skips the native notification when the Connect window is focused
  and visible ("the in-app toast already shows it"). Slack shows the system banner anyway for new messages unless you
  are looking at that exact conversation. Change the rule: always send the native notification, except when the
  notification is for the chat currently open on screen; never skip "Test notification".
- The website card on Home still says "Desktop notifications are off on this device" with "Turn on desktop
  notifications" inside the desktop app — that's the browser-permission card; in the desktop app it should say that
  native notifications are on and point to macOS/Windows settings if the OS has them blocked.
- Mac: the unsigned build may need notification permission in System Settings → Notifications → Connect (check that
  the app appears there; unsigned/ad-hoc apps sometimes don't get banners). A signed build (Apple Developer ID) is
  the long-term fix.
- Windows: native toasts need the app's AppUserModelID set (`app.setAppUserModelId("in.jdconnect.app.desktop")`, Connect's own ID since 0.3.3 — "in.jdconnect.desktop" belongs to the Zulip app) — check
  it's set in main.ts, otherwise toasts don't show from the installed app.

**Done when:** on the Mac app and the Windows app, a test notification and a new DM / @mention appear as a system
banner (top-right on Mac) even while Connect is open, clicking it opens the right chat, and the in-app box doesn't
double up. Rebuild the Mac copy for Amit (`builds/`), and the Windows installer updates itself via the update feed.
