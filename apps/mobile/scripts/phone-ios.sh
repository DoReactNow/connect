#!/bin/sh
# Builds a standalone Release copy of Connect and installs it on your iPhone (no dev server needed).
# Same as Mr Remind's scripts/phone-ios.sh. The Release build talks to https://app.jdconnect.in.
#   sh scripts/phone-ios.sh [device-id]      (iPhone plugged in or on the same Wi-Fi, unlocked)
# Needs Xcode > Settings > Accounts signed in to team Testorithm (YN5CZT6KW4).
set -e
cd "$(dirname "$0")/.."
export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8
export CONNECT_CHANNEL="${CONNECT_CHANNEL:-preview}" # tester build: updates from the "preview" channel (app.config.js)
TEAM="${TEAM:-YN5CZT6KW4}"
DEVICE="${1:-}"
if [ -z "$DEVICE" ]; then DEVICE=$(xcrun devicectl list devices 2>/dev/null | awk '/iPhone/ && /connected|available/ && !/simulated/ {for(i=1;i<=NF;i++) if ($i ~ /^[0-9A-F-]{25,}$/) {print $i; exit}}'); fi
[ -n "$DEVICE" ] || { echo "No iPhone found. Plug it in, unlock it, tap Trust, then run again."; exit 1; }
rm -rf ios
CI=1 npx expo prebuild --platform ios
cd ios
xcodebuild -workspace Connect.xcworkspace -scheme Connect -configuration Release -destination 'generic/platform=iOS' \
  -derivedDataPath build -allowProvisioningUpdates -allowProvisioningDeviceRegistration DEVELOPMENT_TEAM="$TEAM" CODE_SIGN_STYLE=Automatic build
APP=build/Build/Products/Release-iphoneos/Connect.app
[ -f "$APP/main.jsbundle" ] || { echo "Build did not produce $APP"; exit 1; }
xcrun devicectl device install app --device "$DEVICE" "$APP"
xcrun devicectl device process launch --device "$DEVICE" in.jdconnect.app
