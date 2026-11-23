# Deploying Connect (app.jdconnect.in)

Same setup as Junkyard Gold: push to `main` → GitHub Actions (`.github/workflows/deploy.yml`):

1. **Quality check**: typecheck, database migrations + seed on a throwaway Postgres, check that every schema change has a migration, full build.
2. **Build**: one Docker image → `ghcr.io/doreactnow/connect:latest` and `:<commit sha>`.
3. **Deploy** (only when the repo variable `DEPLOY_ENABLED` is `true`): over SSH to the VPS, in `/opt/connect`:
   back up the database → write `.env` from GitHub secrets → pull the image →
   `docker compose -f docker-compose.prod.yml up -d --remove-orphans` → wait for web + realtime health checks.

Until `DEPLOY_ENABLED` is set, steps 1–2 still run on every push, so you can see the build is green before going live.

## What runs on the VPS

| Container | What it does | Reachable from |
|---|---|---|
| `connect_web` | Next.js app: pages, sign-in, API. Runs migrations + base seed on start | `https://app.jdconnect.in` |
| `connect_realtime` | Live connection (Socket.IO) | `https://app.jdconnect.in/socket.io` |
| `connect_worker` | Background jobs: notification delivery (later: lead timer, reminders) | internal only |
| `db` | Postgres 16, data in volume `connect_pgdata` | internal only |
| `redis` | Queue + realtime fan-out, data in volume `connect_redisdata` | internal only |
| `backup` | `pg_dump` every 24 h → `/opt/connect/backups/daily-*.sql.gz`, keeps 14 days | internal only |

Traefik: network `root_default`, entrypoint `websecure`, resolver `mytlschallenge` — the ones Junkyard Gold already uses.
`jdconnect.in` and `www.jdconnect.in` redirect to `app.jdconnect.in` until the marketing site exists.

Memory: expect roughly 600 MB–1 GB for all Connect containers together. The deploy log prints `free -m` first — check it after the first deploy.

## One-time setup (in this order)

### 1. DNS (wherever jdconnect.in is registered)
Add **A records** pointing to the VPS IP (the same IP Junkyard Gold uses):
`app.jdconnect.in`, `jdconnect.in`, `www.jdconnect.in`. Traefik gets the HTTPS certificates by itself once these resolve.

### 2. On the VPS
```
sudo mkdir -p /opt/connect && sudo chown $USER /opt/connect
```
Use the same SSH user and deploy key as Junkyard Gold, or make a new key:
`ssh-keygen -t ed25519 -f connect_deploy -N ""` → append `connect_deploy.pub` to that user's `~/.ssh/authorized_keys`.

### 3. GitHub secrets (Settings → Secrets and variables → Actions)
First, on your Mac in the repo folder, create the generated ones (they go straight into GitHub, never shown):
```
bash scripts/setup-github-secrets.sh
```
That sets `DB_PASSWORD`, `BETTER_AUTH_SECRET`, `REALTIME_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`. Then add by hand:

| Secret | Required | Value |
|---|---|---|
| `VPS_HOST` | yes | VPS IP (same as Junkyard Gold) |
| `VPS_USER` | yes | SSH user that can run `docker` and write `/opt/connect` |
| `VPS_SSH_KEY` | yes | the private deploy key |
| `GHCR_TOKEN` | yes | GitHub token with `read:packages` (the Junkyard Gold one works — secrets are per repo, so add it here too) |
| `SMTP_PASS` | yes | Gmail **app password** for the sending Gmail account (Google Account → Security → 2-Step Verification → App passwords) |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | optional | shows "Continue with Google" (see below) |
| `MICROSOFT_CLIENT_ID` / `MICROSOFT_CLIENT_SECRET` | optional | shows "Continue with Microsoft" (see below) |

**Variables** (same page, Variables tab):

| Variable | Value |
|---|---|
| `SMTP_USER` | the Gmail address that sends sign-in codes |
| `SEED_OWNER_EMAIL` | the email that becomes **Owner** of JD Fusion (e.g. `amit@jdfusion.in`) |
| `DEPLOY_ENABLED` | `true` — add this last, when you're ready for the first launch |

Never change `DB_PASSWORD` after the first deploy: the database is created with it.

### 4. First launch
Actions → "Build & Deploy Connect" → **Run workflow**. When it's green, open https://app.jdconnect.in and sign in with the owner email.

## Google and Microsoft sign-in (optional)
- **Google**: console.cloud.google.com → APIs & Services → Credentials → OAuth client ID → Web application.
  Authorised redirect URI: `https://app.jdconnect.in/api/auth/callback/google`
- **Microsoft**: portal.azure.com → App registrations → New registration → "Accounts in any organizational directory and personal Microsoft accounts".
  Redirect URI (Web): `https://app.jdconnect.in/api/auth/callback/microsoft`. Then Certificates & secrets → New client secret.

Put the IDs/secrets in GitHub secrets and redeploy; the buttons appear automatically. For local testing add
`http://localhost:3000/api/auth/callback/google` (and `/microsoft`) as extra redirect URIs and put the keys in your local `.env`.

## Rollback
On the VPS: set `IMAGE_TAG=<older commit sha>` in `/opt/connect/.env`, then
`docker compose -f docker-compose.prod.yml up -d web realtime worker`.
Database backups: `/opt/connect/backups/` (`pre-deploy-*` before every deploy, `daily-*` every day).
Restore one: `gunzip -c backups/<file>.sql.gz | docker exec -i $(docker ps -qf name=connect-db) psql -U connect connect`
(restore into an empty database).

## Off-site backups (to do)
Backups currently stay on the same VPS, so a lost VPS loses them too. Before other companies use Connect,
copy `/opt/connect/backups` somewhere else every day (e.g. Hostinger backups, an S3/R2 bucket with `rclone`, or Google Drive).

## Error logs
Every service writes one JSON line per error. On the VPS:
`docker logs --since 24h connect_web 2>&1 | grep '"level":"error"'` (same for `connect_realtime`, `connect_worker`).
Logs rotate at 10 MB × 5 files per container.
