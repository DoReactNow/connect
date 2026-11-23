#!/usr/bin/env bash
# Creates Connect's generated production secrets and saves them straight into GitHub
# (Settings → Secrets and variables → Actions). Nothing is printed or written to disk.
#
# Run once from the repo root, after `pnpm install`:   bash scripts/setup-github-secrets.sh
# Safe to re-run ONLY before the first deploy: DB_PASSWORD must never change after the database exists.
set -euo pipefail
REPO="DoReactNow/connect"

command -v gh >/dev/null || { echo "Install the GitHub CLI first: brew install gh"; exit 1; }
gh auth status >/dev/null 2>&1 || { echo "Run: gh auth login"; exit 1; }

if gh secret list -R "$REPO" | grep -q '^DB_PASSWORD'; then
  echo "DB_PASSWORD already exists in GitHub — not touching any secret (changing it would lock out the database)."
  echo "To rotate one secret by hand: gh secret set NAME -R $REPO"
  exit 0
fi

hex() { openssl rand -hex 32; }
printf '%s' "$(hex)" | gh secret set DB_PASSWORD -R "$REPO"
printf '%s' "$(hex)" | gh secret set BETTER_AUTH_SECRET -R "$REPO"
printf '%s' "$(hex)" | gh secret set REALTIME_SECRET -R "$REPO"

KEYS=$(node -e "const k=require('./apps/worker/node_modules/web-push').generateVAPIDKeys();console.log(k.publicKey+' '+k.privateKey)")
printf '%s' "${KEYS% *}" | gh secret set VAPID_PUBLIC_KEY -R "$REPO"
printf '%s' "${KEYS#* }" | gh secret set VAPID_PRIVATE_KEY -R "$REPO"

echo "✅ Saved: DB_PASSWORD, BETTER_AUTH_SECRET, REALTIME_SECRET, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY"
echo "Still to add yourself (see DEPLOY.md): VPS_HOST, VPS_USER, VPS_SSH_KEY, GHCR_TOKEN, SMTP_PASS"
