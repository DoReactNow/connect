#!/bin/sh
# Builds a signed release APK on this Mac and copies it to builds/ (git-ignored). Same as Mr Remind's.
#   sh scripts/android-apk.sh        -> builds/Connect-<version>-<code>.apk  (send to a phone to install)
#   sh scripts/android-apk.sh aab    -> builds/Connect-<version>-<code>.aab  (upload to Google Play)
# Signed with ~/connect-keys (keep that folder safe and backed up: every future APK must use the same key,
# or Android won't install it over the old one; it's also the Play upload key). JS changes after this: scripts/ota.sh.
set -e
cd "$(dirname "$0")/.."
export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8
# Google Play build (aab): updates from the "production" channel; a test APK stays on "preview" (app.config.js)
if [ "$1" = "aab" ]; then export CONNECT_CHANNEL="${CONNECT_CHANNEL:-production}"; else export CONNECT_CHANNEL="${CONNECT_CHANNEL:-preview}"; fi
export JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
export GRADLE_USER_HOME="${GRADLE_USER_HOME:-$HOME/.gradle-connect}"  # own cache, so other projects' Gradle can't lock this build
[ -f "$HOME/connect-keys/keystore.properties" ] || echo "WARNING: ~/connect-keys missing, building with the debug key (test only)."
CI=1 npx expo prebuild --platform android --clean
# Gradle's default memory is too small for this build (fails with "Metaspace")
sed -i '' 's/^org.gradle.jvmargs=.*/org.gradle.jvmargs=-Xmx4g -XX:MaxMetaspaceSize=1g -Dfile.encoding=UTF-8/' android/gradle.properties
V=$(node -p "require('./app.json').expo.version")
C=$(node -p "require('./app.json').expo.android.versionCode")
mkdir -p ../../builds
if [ "$1" = "aab" ]; then
  (cd android && ./gradlew bundleRelease --no-daemon)
  cp android/app/build/outputs/bundle/release/app-release.aab "../../builds/Connect-$V-$C.aab"
  echo "AAB: $(cd ../../builds && pwd)/Connect-$V-$C.aab"
else
  (cd android && ./gradlew assembleRelease --no-daemon -PreactNativeArchitectures=arm64-v8a,armeabi-v7a)
  cp android/app/build/outputs/apk/release/app-release.apk "../../builds/Connect-$V-$C.apk"
  echo "APK: $(cd ../../builds && pwd)/Connect-$V-$C.apk"
fi
