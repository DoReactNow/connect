#!/bin/sh
# Sends the current JavaScript to installed Connect apps (iPhone + Android) over the air via EAS Update. Same as
# Mr Remind's. The app downloads it on launch and uses it the NEXT time it opens (close it fully and reopen).
#   sh scripts/ota.sh "what changed"                         -> tester builds (channel "preview")
#   CHANNEL=production sh scripts/ota.sh "what changed"      -> App Store / Google Play installs (channel "production")
#   CONNECT_RUNTIME=1.0.0 sh scripts/ota.sh "what changed"   -> builds made before 1.1.0 (runtime "1.0.0")
# An update only reaches builds whose native part matches it (runtimeVersion "fingerprint", app.json): after a change
# that needs a new build (native packages, permissions, app.json plugins / schemes), only the new build gets updates.
# Builds older than 1.1.0 use the fixed runtime "1.0.0": reach them with CONNECT_RUNTIME=1.0.0 (JS-only changes).
set -e
cd "$(dirname "$0")/.."
export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8
# app.config.js puts the same channel into the update as the build has, so the fingerprint matches the build's
export CONNECT_CHANNEL="${CHANNEL:-preview}"
npx eas-cli update --channel "$CONNECT_CHANNEL" --environment "$CONNECT_CHANNEL" --message "${1:-update}" --non-interactive
