#!/usr/bin/env bash
# Links the websites to Connect: one new secret per site, saved straight into GitHub for BOTH sides
# (Connect: LEAD_SECRET_<SITE>; website: CONNECT_LEAD_SECRET + CONNECT_LEAD_WEBHOOK_URL). Nothing is printed.
#
#   bash scripts/link-lead-sources.sh            # all four
#   bash scripts/link-lead-sources.sh junkyardgold
#
# After running: redeploy Connect first (it picks up the secrets on start), then deploy the website(s).
# Re-running makes NEW secrets — the site stops sending until both are redeployed.
set -euo pipefail
CONNECT_REPO="DoReactNow/connect"
APP="https://app.jdconnect.in"
repo_for() {
  case "$1" in
    junkyardgold) echo "DoReactNow/junkyard_gold" ;;
    tagorefusion) echo "DoReactNow/tagore_fusion" ;;
    usedenginetransmission) echo "DoReactNow/UsedEngineTransmission" ;;
    junkyardusedparts) echo "DoReactNow/JunkyardUsedParts" ;;
    *) echo "" ;;
  esac
}
command -v gh >/dev/null || { echo "Install the GitHub CLI first: brew install gh"; exit 1; }
gh auth status >/dev/null 2>&1 || { echo "Run: gh auth login"; exit 1; }

sites="$*"; [ -z "$sites" ] && sites="junkyardgold tagorefusion usedenginetransmission junkyardusedparts"
for site in $sites; do
  repo=$(repo_for "$site"); [ -n "$repo" ] || { echo "Unknown site: $site"; exit 1; }
  secret=$(openssl rand -hex 32)
  key=$(echo "$site" | tr '[:lower:]' '[:upper:]')
  printf '%s' "$secret" | gh secret set "LEAD_SECRET_${key}" -R "$CONNECT_REPO"
  printf '%s' "$secret" | gh secret set CONNECT_LEAD_SECRET -R "$repo"
  printf '%s' "$APP/api/hooks/leads/src_${site}" | gh secret set CONNECT_LEAD_WEBHOOK_URL -R "$repo"
  echo "✅ $site linked ($repo)"
done
unset secret
echo "Next: redeploy Connect (Actions → Build & Deploy Connect → Run workflow), then deploy each website."
