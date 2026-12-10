# Windows app on the Microsoft Store

Started 2026-12-10. Amit: "publish this app on Microsoft store so that my office can install it on the windows PC
since the exe you gave me is giving warning while installing on some PCs." Work one step at a time; ask Amit before
each next step and before submitting.

**Why the Store:** Microsoft signs Store apps, so Windows trusts them and the SmartScreen / "unknown publisher" warning
of the unsigned `Connect-Setup-0.3.5.exe` goes away. No code-signing certificate to buy.

## Decisions so far
- **Account:** company account in Partner Center, publisher **Testorithm** (TESTORITHM PRIVATE LIMITED,
  contact@testorithm.com), same publisher as the Apple and Google stores.
- **Name:** **JD Connect**, the same as the phone (Apple refused "Connect" alone). Fallbacks: "JD Connect for Teams",
  "Connect by JD Fusion".
- **Visibility (suggested, not yet confirmed):** "hidden, link only" during the office trial; make it public at launch.

## Steps
1. **Amit: create the developer account and reserve the name.** *Done 2026-12-10: "JD Connect" reserved (MSIX or PWA app, in draft).* Account details submitted
   2026-12-10. **Waiting for Microsoft's company check** ("Mandatory due diligence: Checking", up to 2 working days;
   Microsoft emails contact@testorithm.com and may ask for company documents). After that: partner.microsoft.com/dashboard
   → Apps and games → + New product → MSIX or PWA app → "JD Connect" → Reserve product name.
2. **Amit: send three values to Claude.** *Done 2026-12-10: set as GitHub variables APPX_IDENTITY_NAME=Testorithm.JDConnect,
   APPX_PUBLISHER=CN=A8F61F51-3D80-40D5-AE9D-3492D52EE113, APPX_PUBLISHER_DISPLAY_NAME=Testorithm. Store ID 9P1LG3KTDL80
   (https://apps.microsoft.com/detail/9P1LG3KTDL80).* Partner Center → the app → Product management → **Product identity**:
   `Package/Identity/Name`, `Package/Identity/Publisher` (CN=…), `Package/Properties/PublisherDisplayName`.
3. **Claude: build the Store package (MSIX / appx).** *Done 2026-12-10: `builds/Connect-Store-0.4.0-x64.appx` (GitHub run
   48591919357, run on a side branch so the update server wasn't touched; manifest checked: identity, JD Connect,
   connect://, startup task off). Built by `pnpm dist:appx` (scripts/dist-appx.cjs); main.ts skips its updater when
   `process.windowsStore`. Next: step 4.*
   - In `apps/desktop/electron-builder.yml`, add an `appx` target with those three values (identityName, publisher,
     publisherDisplayName), displayName "JD Connect", and the Store tile images made from `build/icon.png`.
   - The Store copy updates through the Store, so `electron-updater` in `apps/desktop/src/main.ts` (around line 1158)
     must not run when `process.windowsStore` is true. The `.exe` copy keeps its own updater.
   - Check that `app.setAppUserModelId` (main.ts:114), the `connect://` link and notifications still work in the
     packaged Store app.
   - Build it on GitHub's Windows machine (`.github/workflows/desktop.yml`, same job as the `.exe`). Microsoft
     signs it during upload, so no certificate is needed.
4. **Amit + Claude: the listing.** *Done 2026-12-10: all six sections Complete, package Validated. Public audience,
   not discoverable (direct link only), free. Reviewer login: `store.review@testorithm.com` in the "App Review" organisation,
   made on the server with `docker exec … connect-app-web node db/review-account.js` (password chosen by Amit, only in
   Partner Center → Additional Testing Info). Remove after approval with `--remove`.*
   - **Text:** reuse `docs/STORE_LISTING.md`.
   - **Screenshots:** at least 1366×768.
   - **Privacy policy:** `https://app.jdconnect.in/privacy`.
   - **Age rating:** everyone. **Price:** free.
   - **Full-trust note:** answer Microsoft's question about the `runFullTrust` capability. Every Electron desktop app
     needs it. Suggested wording: "Desktop app that needs to show notifications and open links."
5. **Amit: submit.** *Submitted 2026-12-10; waiting for Microsoft's certification.* Microsoft's certification takes about 1–3 working days.
6. **Office:** uninstall the old `.exe` version first (otherwise there are two copies), then install from the Store link.

## Store listing text (English (India)), ready to paste

**Description:**

JD Connect brings your team's chat, tasks and customer leads together in one desktop app.

• Chat: channels, direct messages, group chats, threads, reactions, files and photos.
• Leads: new enquiries from your websites arrive instantly, with a reply timer, call notes, status updates and automatic hand-over if nobody replies in time.
• Tasks: projects, My Tasks, quick add ("Call Sarah @Ravi tomorrow 10am"), reviews, reminders and due dates in your own time zone.
• Built for the desktop: real Windows notifications with Reply, Open and Mark read buttons; a tray icon with unread count; several work accounts side by side; open at login; downloads and find-in-page.

JD Connect is for organisations that use app.jdconnect.in. Your company admin invites you; sign in with your work email, Google or Microsoft.

**Product features** (one per line):
- Team chat with channels, direct messages and threads
- Customer leads with reply timer and automatic hand-over
- Tasks and projects with reminders and reviews
- Windows notifications you can reply to
- Several work accounts in one app
- Light and dark mode

**Search terms:** team chat, tasks, leads, crm, office, messaging, sales

**Copyright and trademark info:** © 2026 JD Fusion

**Developed by:** Testorithm

**Screenshots** (1920×1080, demo data, no real customers): `store/screenshots/windows/` 1-chat, 2-leads, 3-tasks, 4-home.
Captions: "Chat with your team", "Every lead, with a reply timer", "Tasks and projects", "Your day at a glance".

**Notes for certification** (Submission options):
JD Connect is the desktop app for app.jdconnect.in, a team chat, task and customer-lead service for businesses. It needs runFullTrust because it is an Electron desktop app: it shows Windows notifications with reply buttons, keeps a tray icon, supports several accounts and can start at login (off by default). Accounts are created by an organisation's admin. Test account: <reviewer email> / <password> (organisation "Review").
