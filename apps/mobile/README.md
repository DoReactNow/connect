# Connect — phone app (Phase 4)

Expo (React Native) app for iPhone and Android. Same server, sign-in and data as app.jdconnect.in.

## Run in the iPhone simulator (Mac)

```bash
pnpm dev                                   # in the repo root: web + realtime + worker on localhost:3000
cd apps/mobile && LANG=en_US.UTF-8 npx expo run:ios   # first time: builds and installs the app
```

After the first build, `npx expo start` is enough. Sign in with a demo person (e.g. `priya@connect.test`); the
code is printed in the `pnpm dev` terminal.

The simulator talks to `http://localhost:3000`. Release builds talk to `https://app.jdconnect.in`
(override with `EXPO_PUBLIC_API_URL`).

`ios/` and `android/` are generated from `app.json` — don't edit them by hand.
