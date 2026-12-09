// Everything is in app.json; this file only picks the over-the-air update channel and, when asked, an older runtime.
//
// Channel (QA 2026-12-10): tester builds and their updates use "preview" (as before); store builds
// (scripts/ios-store.sh, `scripts/android-apk.sh aab`) use "production", so an update meant for testers never reaches
// store installs. `CHANNEL=production sh scripts/ota.sh "…"` sends an update to store installs.
//
// Runtime: app.json uses runtimeVersion "fingerprint" — a hash of everything native, so an update only goes to builds
// whose native code matches it (an update that needs a newer build can no longer crash an older one).
// Builds made before this change (version 1.0.0, runtime "1.0.0") are reached with
// `CONNECT_RUNTIME=1.0.0 sh scripts/ota.sh "…"` (JavaScript-only changes, nothing that needs build 1.1.0).
module.exports = ({ config }) => {
  const channel = process.env.CONNECT_CHANNEL || "preview";
  const runtime = process.env.CONNECT_RUNTIME;
  return {
    ...config,
    ...(runtime ? { runtimeVersion: runtime } : {}),
    updates: { ...config.updates, requestHeaders: { ...(config.updates?.requestHeaders ?? {}), "expo-channel-name": channel } },
  };
};
