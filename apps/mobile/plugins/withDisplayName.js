const { withInfoPlist, withStringsXml, AndroidConfig } = require("expo/config-plugins");

// The name shown under the app icon. Apple refuses "Connect" on its own (error 90129: it's tied to Apple's
// App Store Connect app), so the phone shows "JD Connect". expo.name stays "Connect" because it also names the
// Xcode project (Connect.xcworkspace), which the build scripts rely on.
const DISPLAY_NAME = "JD Connect";
// Android: "Connect" — Google Play rejected "JD Connect" under its Impersonation policy (2026-12-19). See src/lib/brand.ts.
const ANDROID_NAME = "Connect";

module.exports = function withDisplayName(config) {
  config = withInfoPlist(config, (cfg) => {
    cfg.modResults.CFBundleDisplayName = DISPLAY_NAME;
    cfg.modResults.CFBundleName = DISPLAY_NAME;
    return cfg;
  });
  return withStringsXml(config, (cfg) => {
    cfg.modResults = AndroidConfig.Strings.setStringItem(
      [{ $: { name: "app_name", translatable: "false" }, _: ANDROID_NAME }],
      cfg.modResults,
    );
    return cfg;
  });
};
