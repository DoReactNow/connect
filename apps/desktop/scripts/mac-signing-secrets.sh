#!/bin/sh
# Puts the Mac signing + notarising files into GitHub Actions secrets (docs/MAC_APP.md, step 2).
# Run it yourself in Terminal:   sh apps/desktop/scripts/mac-signing-secrets.sh
# It asks for the files and the password; nothing is printed or written to disk. Needs `gh` signed in.
set -e
cd "$(dirname "$0")/../../.."

printf "Path to the Developer ID .p12 file (drag it here): "; read -r P12
P12=$(printf '%s' "$P12" | sed "s/^'//; s/'$//; s/\\\\ / /g")
[ -f "$P12" ] || { echo "Not found: $P12"; exit 1; }
printf "Password of the .p12 (not shown): "; stty -echo; read -r P12PASS; stty echo; echo

printf "Path to the App Store Connect API key .p8 file (drag it here): "; read -r P8
P8=$(printf '%s' "$P8" | sed "s/^'//; s/'$//; s/\\\\ / /g")
[ -f "$P8" ] || { echo "Not found: $P8"; exit 1; }
printf "Key ID (10 characters, from App Store Connect): "; read -r KEYID
printf "Issuer ID (long id with dashes): "; read -r ISSUER

base64 -i "$P12" | tr -d '\n' | gh secret set MAC_CSC_LINK
printf '%s' "$P12PASS" | gh secret set MAC_CSC_KEY_PASSWORD
gh secret set APPLE_API_KEY_P8 < "$P8"
printf '%s' "$KEYID" | gh secret set APPLE_API_KEY_ID
printf '%s' "$ISSUER" | gh secret set APPLE_API_ISSUER
echo "Done: MAC_CSC_LINK, MAC_CSC_KEY_PASSWORD, APPLE_API_KEY_P8, APPLE_API_KEY_ID, APPLE_API_ISSUER are set."
echo "You can now delete the .p12 and .p8 copies from Downloads (keep them in your password manager)."
