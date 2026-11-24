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

Then:
```bash
cd apps/mobile && LANG=en_US.UTF-8 npx expo run:ios --device --configuration Release
```
Pick your iPhone from the list. If Xcode asks for a team, choose Testorithm (Signing & Capabilities). The release
build talks to app.jdconnect.in, so sign in with your real email.

## 3. Push notifications (needs the Testorithm Expo account — one time)

Push goes through Expo's push service → Apple (APNs) / Google (FCM). Connect's server only stores each phone's
push token; the Apple/Google keys live in the Expo account.

```bash
cd apps/mobile && npx eas-cli@latest login
```
```bash
npx eas-cli@latest init
```
`init` adds the project id to `app.json` (commit it). Then:
```bash
npx eas-cli@latest credentials
```
- iOS: let it create / upload the **Apple Push Notifications key** (Testorithm Apple account).
- Android: upload the **FCM V1 service-account key** from a Firebase project (Project settings → Service accounts).

Rebuild the app afterwards. "You → Notifications on this phone" shows ✓ when the phone is registered.
Optional: an Expo access token as `EXPO_ACCESS_TOKEN` in `/opt/connect-app/.env` (enables push security).

## 4. Android test file (APK) for a colleague's phone

```bash
cd apps/mobile && JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home ANDROID_HOME=$HOME/Library/Android/sdk npx expo prebuild --platform android
```
```bash
cd apps/mobile/android && JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a,armeabi-v7a
```
The file is `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`. Send it to the phone (e.g. Google
Drive), open it, allow "Install unknown apps" for that one time. This test build is signed with a development key —
the Play Store build will use Testorithm's upload key (step 4.8).

## Notes

- `ios/` and `android/` are generated from `app.json` — don't edit them by hand (they're git-ignored).
- CocoaPods needs `LANG=en_US.UTF-8` on this Mac.
- Menus use our own bottom sheet (`src/lib/sheet.tsx`): the system action sheet renders invisibly on iOS 26.
- Conversations use a normal (not inverted) list: inverted lists trigger the iOS 26 scroll-edge blur.
