# JD Connect for Mac — signed download (started 2026-12-12)

Decision (Amit, 2026-12-12): **signed + notarised download from app.jdconnect.in** (Developer ID), not the Mac App
Store for now. Same pattern as the Windows `.exe`: GitHub builds it, it updates itself from
`https://app.jdconnect.in/desktop/updates`.

## Where we are
- Desktop app 0.4.0 (Windows / Linux / Microsoft Store). Mac: only an unsigned 0.3.5 built by hand (Gatekeeper warning,
  no auto-update).
- Ready in code: `apps/desktop/electron-builder.yml` → `mac:` dmg + zip, arm64 + x64, hardened runtime, entitlements
  (`build/entitlements.mac.plist`), `notarize` still commented out. Auto-update (`electron-updater`) already runs on Mac.
- Missing: a **Developer ID Application** certificate (this Mac only has "Apple Development" ones) and an
  **App Store Connect API key** for notarising.

## Steps
1. **Amit: certificate + key** (Testorithm Apple account, team `YN5CZT6KW4`; Developer ID certificates can only be made
   by the **Account Holder**).
   - Xcode → Settings → Accounts → the Testorithm team → **Manage Certificates…** → **+** → **Developer ID Application**.
   - Keychain Access → My Certificates → "Developer ID Application: …" → right-click → **Export** → `.p12` with a
     password (save it in your password manager). Don't put it in the project folder.
   - App Store Connect → Users and Access → **Integrations** → App Store Connect API → Team Keys → **+** → name
     "JD Connect notarize", access **Developer** → download the `.p8` (only once!) and note the **Key ID** and
     **Issuer ID**.
2. **Amit: put them in GitHub** with `sh apps/desktop/scripts/mac-signing-secrets.sh` (asks for the files and the
   password itself; nothing is shown or saved on disk). Secrets: `MAC_CSC_LINK`, `MAC_CSC_KEY_PASSWORD`,
   `APPLE_API_KEY_P8`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`.
3. **Claude: Mac job on GitHub** — `.github/workflows/desktop.yml` gets a macOS job (sign + notarise, arm64 + x64, dmg +
   zip + `latest-mac.yml`); the existing "Publish to the update server" step copies them to the VPS.
4. **Claude + Amit: test** — install the `.dmg` on this Mac: opens with no warning, signs in, notifications, tray,
   then an update 0.4.1 arrives by itself.
5. **Claude: download page** — `apps/web/src/lib/site/config.ts` → `mac.live = true` with the `.dmg` links (Apple
   Silicon / Intel); deploy with Amit's go-ahead.

## Status
- 2026-12-12: steps 1–4 done. Signed 0.4.0 accepted by macOS ("Notarized Developer ID, Testorithm Private Limited"),
  installed on Amit's Mac and working. Published with the 0.4.0 desktop release; download page has a Mac section
  (reads `latest-mac.yml`). Self-update not proved yet: check it when the next desktop version ships.
- The app's file is **Connect.app** on purpose: the Zulip app is already "JD Connect.app" in /Applications and would be
  overwritten. Rename when Zulip is retired.
- Keep `DeveloperID.p12` + its password and the `.p8` safe. The certificate is needed for every Mac update.
