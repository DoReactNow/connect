# In progress (2026-12-10): Windows app on the Microsoft Store

Next: `docs/MICROSOFT_STORE.md`, step 5: submitted for certification 2026-12-10, waiting for Microsoft (1–3 working days).
Then step 6 (office installs from https://apps.microsoft.com/detail/9P1LG3KTDL80) and remove the reviewer login. Latest phone builds: 1.0.0 (5),
named "JD Connect", on TestFlight; Android `builds/Connect-1.0.0-5.apk`.

# Now: office trial (2026-11-26 → about 2026-12-26), then the public launch

Amit (2026-11-26): "I want all my office to use this app for 1 month or so and then we will make it live for everyone else."
Office builds are in `builds/` (iPhone 1.0.0 (3) for TestFlight, Android 1.0.0 (3) APK, Windows 0.3.5, Mac 0.3.5).
Fix what the office reports one step at a time; phone JS changes go out with `ota.sh`. The public-launch plan below
and in `docs/PUBLIC_LAUNCH.md` starts after the trial (Step 1 there is still to do).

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
