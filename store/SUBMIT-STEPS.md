# Submitting Connect to the App Store and Google Play

Same steps as Mr Remind (`../reminder_app/store/SUBMIT-STEPS.md`). Everything to paste is in
`docs/STORE_LISTING.md`. Build files go to the git-ignored `builds/` folder:

```bash
cd apps/mobile && sh scripts/ios-store.sh
```
```bash
cd apps/mobile && sh scripts/android-apk.sh aab
```
They give `builds/Connect-<version>-<build>.ipa` (iPhone) and `builds/Connect-<version>-<code>.aab` (Google Play).
Before each new upload, raise `expo.ios.buildNumber` and `expo.android.versionCode` in `apps/mobile/app.json`.

Before you start: create the **reviewer account** in a small review organisation (not JD Fusion's real data),
with a password, and add a few sample chats, leads and tasks so reviewers see a real app
(`docs/STORE_LISTING.md` → Review notes).

---

## Apple: App Store Connect (contact@testorithm.com)

1. **Create the app:** appstoreconnect.apple.com → Apps → **+** → New App
   - Platform iOS · Name `Connect` (see STORE_LISTING) · Primary language English (U.S.)
   - Bundle ID **in.jdconnect.app** (already registered by our builds) · SKU `connect-ios` · Full access
2. **Upload the build:** open **Transporter** (free on the Mac App Store), sign in with contact@testorithm.com,
   drag in the `.ipa`, Deliver. Processing takes 10–30 min; you get an email.
3. **TestFlight first** (decision: test before the stores): TestFlight → Internal testing → add the sales team →
   they install the TestFlight app and get the build.
4. **App Information:** subtitle, category Business, Content Rights "does not contain third-party content",
   Age Rating questionnaire → all None → 4+.
5. **Pricing and Availability:** Free, all countries (or India + US).
6. **App Privacy:** Privacy Policy URL `https://app.jdconnect.in/privacy` + the answers in STORE_LISTING.
7. **Version page:** screenshots (6.9" set), description, keywords, support URL `https://app.jdconnect.in/support`,
   copyright, then pick the **build**.
8. **App Review Information:** sign-in required **Yes** → reviewer email + password; contact name, phone, email.
9. **Add for Review → Submit.** Typical review: 1–3 days.

## Google Play Console (Testorithm)

1. **Create app:** play.google.com/console → Create app → Name `Connect` · English · App · Free · accept the
   declarations.
2. **Set up your app** checklist: privacy policy URL · App access (reviewer account) · Ads: No · Content rating ·
   Target audience 18+ (business app) · Data safety (from STORE_LISTING) · store listing text, icon 512,
   feature graphic, phone screenshots · Category Business.
3. **Release:** Testing → **Internal testing** → Create release → upload the `.aab` → add testers → roll out.
   Play App Signing: accept "Google manages the app signing key". Our key in **`~/connect-keys`** becomes the
   **upload key** — back that folder up; losing it means asking Google to reset the upload key.
4. **Production** → Create release → "Add from library" → same bundle → release notes → **Send for review**.
   Organisation account, so no 14-day closed test is needed. First review: usually 1–7 days.

---

### After launch
- JS/design changes go out with `sh apps/mobile/scripts/ota.sh "what changed"` (no store review).
- Native changes (new packages, permissions, plugins) need a new build: bump `version` / build numbers in
  `apps/mobile/app.json`, then build and upload again.
