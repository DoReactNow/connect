const { withAndroidManifest } = require("expo/config-plugins");

// Android 11+ only lets an app see other apps it declares in <queries>. Without this, Linking.canOpenURL("rcmobile://…")
// is always false, so the lead screen couldn't tell whether RingCentral is installed (lib/call.ts). The iPhone
// equivalent is LSApplicationQueriesSchemes in app.json. android/ is regenerated on prebuild, so it's here.
const SCHEMES = ["rcmobile"];

module.exports = function withAndroidQueries(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest.queries = manifest.queries ?? [{}];
    const q = manifest.queries[0];
    q.intent = q.intent ?? [];
    for (const scheme of SCHEMES) {
      const has = q.intent.some((i) => (i.data ?? []).some((d) => d.$?.["android:scheme"] === scheme));
      if (!has) q.intent.push({ action: [{ $: { "android:name": "android.intent.action.VIEW" } }], data: [{ $: { "android:scheme": scheme } }] });
    }
    return cfg;
  });
};
