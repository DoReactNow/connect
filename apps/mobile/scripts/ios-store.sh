#!/bin/sh
# Builds the App Store .ipa (Release, signed for App Store Connect) and copies it to builds/. Same as Mr Remind's.
#   sh scripts/ios-store.sh
# Bump expo.version / expo.ios.buildNumber in app.json first. Upload the .ipa with Transporter
# (contact@testorithm.com), or `xcrun altool --upload-app`.
# Needs Xcode > Settings > Accounts signed in to team Testorithm (YN5CZT6KW4).
set -e
cd "$(dirname "$0")/.."
export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8
# Store build: over-the-air updates come from the "production" channel (app.config.js; ota.sh with CHANNEL=production)
export CONNECT_CHANNEL="${CONNECT_CHANNEL:-production}"
TEAM="${TEAM:-YN5CZT6KW4}"
V=$(node -p "require('./app.json').expo.version")
B=$(node -p "require('./app.json').expo.ios.buildNumber")
rm -rf ios
CI=1 npx expo prebuild --platform ios
cd ios
xcodebuild -workspace Connect.xcworkspace -scheme Connect -configuration Release -destination 'generic/platform=iOS' \
  -archivePath build/Connect.xcarchive -allowProvisioningUpdates DEVELOPMENT_TEAM="$TEAM" CODE_SIGN_STYLE=Automatic archive
cat > build/ExportOptions.plist <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>export</string>
  <key>teamID</key><string>$TEAM</string>
  <key>signingStyle</key><string>automatic</string>
  <key>uploadSymbols</key><true/>
  <key>manageAppVersionAndBuildNumber</key><false/>
</dict>
</plist>
PLIST
xcodebuild -exportArchive -archivePath build/Connect.xcarchive -exportPath build/export \
  -exportOptionsPlist build/ExportOptions.plist -allowProvisioningUpdates
mkdir -p ../../../builds
cp build/export/*.ipa "../../../builds/Connect-$V-$B.ipa"
echo "IPA: $(cd ../../../builds && pwd)/Connect-$V-$B.ipa"
