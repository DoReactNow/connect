# Connect — ready-to-publish checklist (2026-11-25)

How to submit, click by click: `store/SUBMIT-STEPS.md`. Listing text and privacy answers: `docs/STORE_LISTING.md`.
This file says **what is ready** and **what only Amit can do**, in order.

## Ready (done in code, tested)

| Store rule | Where it is |
|---|---|
| **Delete my account** (Apple 5.1.1(v), Google Play) | Phone: You → Delete my account. Web: Settings → My profile. Public page: **https://app.jdconnect.in/delete-account** (put this link in Play Console → Data safety → "Delete account URL"). The person is signed out and switched off at once; the admin sees "Deletion requested" in Settings → Members → **Delete personal data**; done automatically after 30 days. The only owner of an organisation must hand over first. |
| **Reviewer sign-in** without JD Fusion data | Separate "App Review" organisation with made-up people, chats, tasks and 2 leads (its demo website never syncs anywhere). Script: `packages/db/src/review-account.ts`. |
| Privacy manifest, permission texts (camera, photos, Face ID), no tracking | `apps/mobile/app.json` |
| **Android permissions** the app doesn't use are blocked (microphone, draw-over-apps, old storage) | `app.json → android.blockedPermissions`. Takes effect in the **next APK/AAB build**. |
| Privacy, terms, support pages | https://app.jdconnect.in/privacy · /terms · /support |
| **Screenshots** from demo data | `store/screenshots/ios-6.9/` (1320 × 2868, iPhone 6.9" — Apple scales it for smaller iPhones; retaken 2026-12-12) and `store/screenshots/android/` (1200 × 2400, Play's 2:1 limit). Retake any time: `EXPO_PUBLIC_SCREENSHOTS=1 npx expo start` hides the developer warning bar. |

## Amit — in this order

1. **Fill in the contact details on the server** (the support and privacy pages show "the company that runs your Connect
   workspace" and no email today; both stores need a real contact). On the VPS, in `/opt/connect-app/.env`:
   `LEGAL_ENTITY_NAME=…` and `SUPPORT_EMAIL=…`, then restart: `cd /opt/connect-app && docker compose -f docker-compose.prod.yml up -d web`.
2. **Create the reviewer login** on the server (choose a password of 10+ characters and a reviewer email that is *not* a
   real Connect user — e.g. a new address on a domain you own):
   ```
   docker exec -e REVIEW_EMAIL=reviewer@yourdomain.com -e REVIEW_PASSWORD='choose-one' connect-app-web node db/review-account.js
   ```
   Check it by signing in at app.jdconnect.in with that email + password (you'll land in "App Review", not JD Fusion).
   Remove it after approval if you like: same command with `--remove` at the end.
3. **New phone builds** (native change: Android permissions): `sh apps/mobile/scripts/android-apk.sh aab` (Google Play
   needs the `.aab`) and `sh apps/mobile/scripts/phone-ios.sh`. Bump `ios.buildNumber` / `android.versionCode` in
   `app.json` first if a build with the same number was already uploaded.
4. **App Store Connect** (Testorithm): New App → bundle `in.jdconnect.app` → TestFlight with the sales team first →
   then the version page: screenshots from `store/screenshots/ios-6.9/`, App Privacy answers, review notes with the
   reviewer email + password from step 2. (`store/SUBMIT-STEPS.md` → Apple.)
5. **Google Play Console** (Testorithm): Create app → App access = the reviewer login → Data safety (same answers +
   delete-account URL above) → Internal testing with the `.aab` → Production. (`store/SUBMIT-STEPS.md` → Google.)
6. **Back up `~/connect-keys`** (Android signing key) somewhere safe before the first Play upload — every future update
   must be signed with it.

## Good to know

- **Updates after launch:** phone code changes still go out with `sh apps/mobile/scripts/ota.sh "…"` (store builds use
  the same "preview" channel as the test builds today). If you later want testers to get updates before customers, we
  split it into a test channel and a store channel.
- **Desktop apps** (`.exe`, `.deb`) are separate from the phone stores: still unsigned (Windows shows a SmartScreen
  warning) and no Mac build until there's an Apple Developer ID certificate. See `docs/NEEDS_AMIT.md`.
