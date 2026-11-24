const { withAppBuildGradle } = require("expo/config-plugins");

// Release signing for the Android APK / AAB (same as Mr Remind). The key lives OUTSIDE the project at
// ~/connect-keys (keystore.properties holds the path and passwords). Every APK must be signed with the same key,
// or Android refuses to install it over the old one; for Google Play it is the upload key. Without the file the
// build falls back to the debug key so local builds still work. android/ is regenerated on prebuild, so it's here.
module.exports = function withAndroidSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let g = cfg.modResults.contents;
    if (g.includes("connectKeysFile")) return cfg;
    const loader = `
def connectKeys = new Properties()
def connectKeysFile = new File(System.getProperty("user.home"), "connect-keys/keystore.properties")
if (connectKeysFile.exists()) { connectKeysFile.withInputStream { connectKeys.load(it) } }
`;
    g = g.replace(/^android \{/m, loader + "\nandroid {");
    g = g.replace(/signingConfigs \{/, `signingConfigs {
        release {
            if (connectKeysFile.exists()) {
                storeFile file(connectKeys['storeFile'])
                storePassword connectKeys['storePassword']
                keyAlias connectKeys['keyAlias']
                keyPassword connectKeys['keyPassword']
            }
        }`);
    g = g.replace(
      /(buildTypes \{[\s\S]*?release \{[\s\S]*?)signingConfig signingConfigs\.debug/,
      "$1signingConfig connectKeysFile.exists() ? signingConfigs.release : signingConfigs.debug",
    );
    cfg.modResults.contents = g;
    return cfg;
  });
};
