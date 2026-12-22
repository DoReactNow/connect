# Deploying Connect (app.jdconnect.in)

Same setup as Junkyard Gold: push to `main` → GitHub Actions (`.github/workflows/deploy.yml`):

1. **Quality check**: typecheck, database migrations + seed on a throwaway Postgres, check that every schema change has a migration, full build.
2. **Build**: one Docker image → `ghcr.io/doreactnow/connect:latest` and `:<commit sha>`.
3. **Deploy** (only when the repo variable `DEPLOY_ENABLED` is `true`): over SSH to the VPS, in `/opt/connect-app`:
   back up the database → write `.env` from GitHub secrets → pull the image →
   `docker compose -f docker-compose.prod.yml up -d --remove-orphans` → wait for web + realtime health checks.

Until `DEPLOY_ENABLED` is set, steps 1–2 still run on every push, so you can see the build is green before going live.

## What runs on the VPS

| Container | What it does | Reachable from |
|---|---|---|
| `connect-app-web` | Next.js app: pages, sign-in, API. Runs migrations + base seed on start | `https://app.jdconnect.in` |
| `connect-app-realtime` | Live connection (Socket.IO) | `https://app.jdconnect.in/socket.io` |
| `connect-app-worker` | Background jobs: notification delivery (later: lead timer, reminders) | internal only |
| `db` | Postgres 16, data in volume `connect-app_pgdata` | internal only |
| `redis` | Queue + realtime fan-out, data in volume `connect-app_redisdata` | internal only |
| (volume) `connect-app_files` | Chat uploads (≤ 2 MB each), mounted in `connect-app-web` at `/data/files` | — |
| `backup` | `pg_dump` every 24 h → `/opt/connect-app/backups/daily-*.sql.gz` (14 days) + chat files → `files-*.tgz` (7 days) | internal only |

Traefik: network `root_default`, entrypoint `websecure`, resolver `mytlschallenge` — the ones Junkyard Gold already uses.
**Connect uses only `app.jdconnect.in`.** `jdconnect.in`, `www`, `api` and `hrm` keep pointing at the existing
Zulip / other services and Connect never routes them (decision D01 in `docs/DECISIONS.md`). Every container,
volume and Traefik router is prefixed `connect-app` so nothing can collide with Zulip.

Memory: expect roughly 600 MB–1 GB for all Connect containers together. The deploy log prints `free -m` first — check it after the first deploy.

## One-time setup (in this order)

### 1. DNS — done
`app.jdconnect.in` → `82.29.165.21` is in place. **Leave the other jdconnect.in records exactly as they are** (Zulip).
Traefik gets the HTTPS certificate for `app.jdconnect.in` by itself on the first deploy.

### 1b. What already runs on this VPS (checked from the `KashishKami/jd_connect_v2` repo)
All behind the same Traefik (`root_default`, entrypoints `web` + `websecure`, resolver `mytlschallenge`):

| Address | Service | VPS folder | Containers / routers |
|---|---|---|---|
| `jdconnect.in` | Zulip chat (current team chat) | `/opt/jdconnect/zulip` | router `zulip` |
| `api.jdconnect.in` | JD Connect v2 HRM backend (talks to Zulip: user provisioning, attendance posts) | `/opt/jdconnect_v2` | `jdconnect_api`, `jdconnect_postgres`, router `jdconnect-api` |
| `hrm.jdconnect.in` | HRM portal (HR dashboard + attendance clock) | `/opt/jdconnect_v2` | `jdconnect_portal`, router `jdconnect-portal` |
| `app.jdconnect.in` | **Connect (this repo)** | `/opt/connect-app` | `connect-app-*`, routers `connectapp-*` |

No folder, container, volume, network or router name overlaps, and Connect has its own Postgres and Redis.
That Traefik has no global HTTP→HTTPS redirect, so Connect defines its own (`connectapp-https`).

**Memory:** Zulip alone usually needs 2–3 GB of RAM. The deploy log prints `free -m` before every deploy — after
the first one, check there is still ≥ 1 GB free. If not, Connect should move to its own VPS sooner.

### 2. On the VPS
```
sudo mkdir -p /opt/connect-app && sudo chown $USER /opt/connect-app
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
| `VPS_USER` | yes | SSH user that can run `docker` and write `/opt/connect-app` |
| `VPS_SSH_KEY` | yes | the private deploy key |
| `GHCR_TOKEN` | yes | GitHub token with `read:packages` (the Junkyard Gold one works — secrets are per repo, so add it here too) |
| `SMTP_PASS` | yes | Gmail **app password** for the sending Gmail account (Google Account → Security → 2-Step Verification → App passwords) |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | optional | shows "Continue with Google" (see below) |
| `MICROSOFT_CLIENT_ID` / `MICROSOFT_CLIENT_SECRET` | optional | shows "Continue with Microsoft" (see below) |

**Variables** (same page, Variables tab):

| Variable | Value |
|---|---|
| `SMTP_USER` | the Gmail address that sends sign-in codes — **must be the same Gmail account the `SMTP_PASS` app password belongs to** (a Secret with this name works too) |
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
On the VPS: set `IMAGE_TAG=<older commit sha>` in `/opt/connect-app/.env`, then
`docker compose -f docker-compose.prod.yml up -d web realtime worker`.
Database backups: `/opt/connect-app/backups/` (`pre-deploy-*` before every deploy, `daily-*` every day).
Restore one: `gunzip -c backups/<file>.sql.gz | docker exec -i $(docker ps -qf label=com.docker.compose.project=connect-app -f label=com.docker.compose.service=db) psql -U connect connect`
(restore into an empty database).

## Off-site backups (to do)
Backups currently stay on the same VPS, so a lost VPS loses them too. Before other companies use Connect,
copy `/opt/connect-app/backups` somewhere else every day (e.g. Hostinger backups, an S3/R2 bucket with `rclone`, or Google Drive).

## Sign-in code not arriving?
1. GitHub → Variables: `SMTP_USER` set? (The deploy now refuses to run without it.)
2. On the VPS: `docker logs --since 1h connect-app-web 2>&1 | grep -i "sign-in code"` —
   `emailed` means Gmail accepted it (check spam/quarantine on the receiving side); `FAILED` shows Gmail's reason
   (usually a wrong app password, or `SMTP_USER` not matching the account the app password was made for).

## Error logs
Every service writes one JSON line per error. On the VPS:
`docker logs --since 24h connect-app-web 2>&1 | grep '"level":"error"'` (same for `connect-app-realtime`, `connect-app-worker`).
Logs rotate at 10 MB × 5 files per container.

## Memory (since the 2026-12-16 outage)
The website can use at most 1 GB (realtime and worker 768 MB): if one goes over, Docker restarts only that container,
not the whole server (`docker-compose.prod.yml`, `mem_limit`). The website writes one memory line a minute, and a
"memory high" line with the busiest and still-running requests when it passes 600 MB (`apps/web/src/lib/memory-watch.ts`):
`docker logs --since 1h connect-app-web 2>&1 | grep '"memory'`
Restarted because of the limit? `docker inspect -f 'restarts={{.RestartCount}} oom={{.State.OOMKilled}}' connect-app-web`

## Leads go-live (Phase 1)

Do this **one website at a time**, starting with Junkyard Gold. Nothing reaches customers differently: the site keeps
working exactly as today, it just also tells Connect.

1. **Link the site** (makes one secret and saves it in GitHub for both Connect and the site; nothing is printed):
   `bash scripts/link-lead-sources.sh junkyardgold`
2. **Redeploy Connect** (Actions → "Build & Deploy Connect" → Run workflow) so it picks up `LEAD_SECRET_JUNKYARDGOLD`.
3. **Deploy the site**: merge its `connect-leads` branch into `main` and push (that site's own deploy runs).
4. **Check**: submit a test quote on the website → it appears in Connect → Leads within a few seconds.
   Settings → Lead sources shows "Receiving".
5. **Turn on sync back**: Settings → Lead sources → tick "Send status, assignee…" (endpoint is pre-filled) → Save.
   Assign the test lead in Connect and check the site admin shows the same person.
6. Repeat for `tagorefusion` and `usedenginetransmission`.

If a site and Connect disagree on the secret, the site keeps retrying for 24 h (no lead is lost in that time) —
re-run step 1 for that site and redeploy both.

## Tasks + IP access (Phase 3)
- Migrations 0006–0008 run on deploy (teams, locations, tasks, IP rules). Task numbers for JD Fusion start at `JD-1`.
- Connect reads the visitor's address from the `X-Real-Ip` header Traefik adds (DNS points straight at the VPS, no CDN in front). If a CDN is ever put in front, the office address it shows will be the CDN's — update `apps/web/src/lib/access.ts` first.
- **Locked out by an IP rule?** On the VPS, add `CONNECT_IP_RULES_OFF=1` to `/opt/connect-app/.env`, then run `docker compose -f docker-compose.prod.yml up -d` in `/opt/connect-app`. Fix the rule in Settings → Access, remove the line and run the same command again. Owners are never blocked.

## Phone app (Phase 4)
- Migration 0010 adds `mobile_devices` (phone push tokens) and `org_settings.app_lock`.
- Push goes to `https://exp.host/--/api/v2/push/send` from the worker. Optional `EXPO_ACCESS_TOKEN` in `.env`.
- Phones use the same Traefik routes (`/api/*` and `/socket.io`) — nothing new to open on the VPS.

## Moving off Zulip: jdconnect.in becomes the public website (steps 1–2 done 2026-12-22; Zulip + HRM backed up and stopped the same day, data still on the server)
Two servers: Connect is on 191.215.53.227; Zulip and the HRM (`api.` + `hrm.jdconnect.in`) are on 82.29.165.21.
The app stays on app.jdconnect.in (built into the phone apps, desktop apps and the lead websites).

1. **DNS (Hostinger):** A records `jdconnect.in` and `www` → `191.215.53.227`. Leave `app`, `api` and `hrm` alone.
   Order matters: DNS first, then step 2, or Traefik can't get the certificate. Expect some minutes with a warning page.
2. **Push `main`** (routers in docker-compose.prod.yml, rules in apps/web/src/lib/site/hosts.ts). Check all three names.
   Undo: point the two DNS records back to 82.29.165.21.
3. **Zulip AND the HRM go (Amit 2026-12-22: "we don't need that anymore").** On 82.29.165.21: list the containers, back up
   both databases and Zulip's uploads, copy the backups off the server, then stop only those containers. Then remove the
   DNS records `api` and `hrm`. Delete the data only after Amit confirms the backups open.
   Script: `scripts/retire-zulip-hrm.sh` (rehearsed 2026-12-22 on stand-in containers; it stops things only after the backup
   passes its checks, and deletes nothing). Undo: `docker start` the 8 containers named in it. A push to the HRM repo could
   deploy the HRM again: its developer must switch that off.
   **Ran 2026-12-22:** backup in `/opt/backups/zulip-hrm-20261222-1549` (HRM 19 tables, Zulip 100 tables, 18,842 files; 4.9 GB).
   DNS `api` + `hrm` removed by Amit; the HRM developer has been told. Amit asked on 2026-12-22 to delete the old data:
   `scripts/delete-zulip-hrm.sh` (rehearsed; asks for DELETE; keeps the backup, which exists only on that server).
4. **NEVER cancel, reset or reinstall that server:** it also runs mrremind.com (+ api.), hustleforever.com,
   boringscholars.com, piggieai.com, tomorrowstrip.com, billsdaddy.com and n8n (checked 2026-12-22, all live), behind one
   shared Traefik. Don't stop Traefik or run a server-wide `docker prune`.
