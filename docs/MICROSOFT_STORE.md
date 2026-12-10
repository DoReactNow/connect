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
2. **Amit: send three values to Claude.** *Next.* Partner Center → the app → Product management → **Product identity**:
   `Package/Identity/Name`, `Package/Identity/Publisher` (CN=…), `Package/Properties/PublisherDisplayName`.
3. **Claude: build the Store package (MSIX / appx).**
   - In `apps/desktop/electron-builder.yml`, add an `appx` target with those three values (identityName, publisher,
     publisherDisplayName), displayName "JD Connect", and the Store tile images made from `build/icon.png`.
   - The Store copy updates through the Store, so `electron-updater` in `apps/desktop/src/main.ts` (around line 1158)
     must not run when `process.windowsStore` is true. The `.exe` copy keeps its own updater.
   - Check that `app.setAppUserModelId` (main.ts:114), the `connect://` link and notifications still work in the
     packaged Store app.
   - Build it on GitHub's Windows machine (`.github/workflows/desktop.yml`, same job as the `.exe`). Microsoft
     signs it during upload, so no certificate is needed.
4. **Amit + Claude: the listing.**
   - **Text:** reuse `docs/STORE_LISTING.md`.
   - **Screenshots:** at least 1366×768.
   - **Privacy policy:** `https://app.jdconnect.in/privacy`.
   - **Age rating:** everyone. **Price:** free.
   - **Full-trust note:** answer Microsoft's question about the `runFullTrust` capability. Every Electron desktop app
     needs it. Suggested wording: "Desktop app that needs to show notifications and open links."
5. **Amit: submit.** Microsoft's certification takes about 1–3 working days.
6. **Office:** uninstall the old `.exe` version first (otherwise there are two copies), then install from the Store link.
