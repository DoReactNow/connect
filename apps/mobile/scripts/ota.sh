#!/bin/sh
# Sends the current JavaScript to every installed Connect app (iPhone + Android) over the air via EAS Update,
# channel "preview". Same as Mr Remind's. The app downloads it on launch and uses it the NEXT time it opens
# (close it fully and reopen).
#   sh scripts/ota.sh "what changed"
# Only JS/design changes can go over the air. New native packages, permissions or app.json plugin changes need a
# new build (scripts/phone-ios.sh and scripts/android-apk.sh). If you bump "version" in app.json, old builds stop
# receiving updates (runtimeVersion follows the app version), so rebuild both after a version bump.
set -e
cd "$(dirname "$0")/.."
export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8
npx eas-cli update --channel "${CHANNEL:-preview}" --environment "${CHANNEL:-preview}" --message "${1:-update}" --non-interactive
