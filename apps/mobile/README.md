# Connect — phone app (Phase 4)

Expo (React Native) app for iPhone and Android. Same server, sign-in and data as app.jdconnect.in. Every action
goes through the website's own rules (`/api/m/rpc` → the same server actions), so the app and the web never
disagree.

| | Simulator / dev build | Release build (Amit's iPhone, APK) |
|---|---|---|
| Server | `http://localhost:3000` (+ realtime `:4001`) | `https://app.jdconnect.in` |
| Override | `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_REALTIME_URL` | same |

## 1. Run in the iPhone simulator (Mac)

```bash
pnpm dev
```

```bash
cd apps/mobile && LANG=en_US.UTF-8 npx expo run:ios
```

Sign in with a demo person (e.g. `priya@connect.test`); the code is printed in the `pnpm dev` terminal.
After the first build, `npx expo start` is enough.

## 2. Put it on Amit's iPhone (Testorithm Apple team)

One-time:
1. Xcode → Settings → Accounts → **+** → sign in with the Testorithm Apple ID.
2. On the iPhone: Settings → Privacy & Security → **Developer Mode** → on (the phone restarts).
3. Connect the iPhone to the Mac with a cable and tap **Trust**.

Then (same scripts as Mr Remind, `../reminder_app/mrremind-mobile/scripts`):
```bash
cd apps/mobile && sh scripts/phone-ios.sh
```
It builds a Release copy, installs it and opens it. The release build talks to app.jdconnect.in, so sign in with
your real email.

## 3. Android APK / Play Store file

```bash
cd apps/mobile && sh scripts/android-apk.sh
```
Gives `builds/Connect-<version>-<code>.apk`. Send it to the phone (e.g. Google Drive), open it, allow "Install
unknown apps" that one time. `sh scripts/android-apk.sh aab` gives the `.aab` file for Google Play.

Signed with the key in **`~/connect-keys`** (outside the project, never in git). Back that folder up: every future
APK must be signed with the same key, or Android won't install it over the old one; it's also the Play upload key.

## 4. App Store file

```bash
cd apps/mobile && sh scripts/ios-store.sh
```
Bump `version` / `ios.buildNumber` in `app.json` first. Gives `builds/Connect-<version>-<build>.ipa`; upload it with
Transporter (contact@testorithm.com).

## 5. Updates without a new build (over the air)

```bash
cd apps/mobile && sh scripts/ota.sh "what changed"
```
JS/design changes reach every installed app through EAS Update (project `@doreactnow/connect`, channel "preview").
The phone downloads it on launch and uses it the next time the app opens. New native packages, permissions or plugins
need new builds. `runtimeVersion` follows the app `version`, so after a version bump rebuild both apps.

## 6. Push notifications

Push goes through Expo's push service → Apple (APNs) / Google (FCM). Connect's server only stores each phone's
push token; the Apple/Google keys live in the Expo project `@doreactnow/connect` (under Amit's own Expo account, same
as Mr Remind; already linked in `app.json`).

```bash
cd apps/mobile && npx eas-cli@latest credentials
```
- iOS: let it create / upload the **Apple Push Notifications key** (Testorithm Apple account; Amit signs in).
- Android: upload the **FCM V1 service-account key** from a Firebase project (Project settings → Service accounts).

Rebuild the app afterwards. "You → Notifications on this phone" shows ✓ when the phone is registered.
Optional: an Expo access token as the GitHub secret `EXPO_ACCESS_TOKEN` (enables push security; the deploy writes it to the server).

## Notes

- `ios/` and `android/` are generated from `app.json` — don't edit them by hand (they're git-ignored).
- CocoaPods needs `LANG=en_US.UTF-8` on this Mac.
- Menus use our own bottom sheet (`src/lib/sheet.tsx`): the system action sheet renders invisibly on iOS 26.
- Conversations use a normal (not inverted) list: inverted lists trigger the iOS 26 scroll-edge blur.
