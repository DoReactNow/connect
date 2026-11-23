# Connect

Team chat + task management for companies, with a lead-intake module. Built for **JD Fusion** first, multi-tenant from day one. No audio/video calls.

- Web: app.jdconnect.in · Desktop (macOS/Windows/Linux) · Mobile (Android, then iOS)
- Design canvas (all screens): see `design/` — boards are `.dc.html` files plus `canvas.json`
- Design tokens: `packages/tokens/` (`tokens.json`, `tokens.css`, `tailwind-preset.cjs`)

## Project layout
- `apps/web` — Next.js web app: sign-in, org switcher, notifications, settings (port 3000, `/api/health`)
- `apps/realtime` — Socket.IO live-connection server (port 4001, `/health`)
- `apps/worker` — background jobs (BullMQ on Redis): notification delivery, later lead timers and reminders
- `packages/db` — database schema (Drizzle), migrations, seed data
- `packages/shared` — code shared by all three (event names, types, error logging)
- `packages/tokens` — design tokens, wired into Tailwind in `apps/web`

## Run it on your computer
Needs Node 22, pnpm and Docker Desktop. From this folder:
```
pnpm install
cp .env.example .env        # first time only, then fill in the secrets (see the comments in it)
pnpm services:up            # starts Postgres (port 5433) + Redis in Docker
pnpm db:migrate             # creates/updates the database tables
pnpm db:seed                # JD Fusion, test staff, sample leads (safe to run again)
pnpm dev                    # starts web, realtime and worker
```
Open http://localhost:3000 and sign in with any seeded email, e.g. `amit@jdfusion.in` (Owner) or
`priya@connect.test` (Admin). Without a Gmail app password in `.env`, the 6-digit code is **printed in the
terminal** where `pnpm dev` runs (look for `CODE:`).

Stop with Ctrl+C, then `pnpm services:down`.

Other commands: `pnpm build`, `pnpm typecheck`, `pnpm db:generate` (after changing `packages/db/src/schema`), `pnpm db:studio` (browse the database).

## Deploying
See [DEPLOY.md](DEPLOY.md) — same pattern as Junkyard Gold (GitHub Actions → GHCR → VPS with Traefik).

## Docs
- `docs/BUILD_PLAN.md` — phases 0–6 with scope and exit tests
- `docs/DECISIONS.md` — risks & decisions log
- `docs/STACK.md` — tech stack (confirmed: self-hosted on the Hostinger VPS)
- `docs/PHASE0.md` — Phase 0 step checklist
- `docs/DESIGN_PROMPTS.md` — the original design brief

## Regenerating the design boards
```
cd design/generator && for f in main ds p2 p3 p4 p5 p6 p7 p8 risks2 plan; do python3 $f.py ../boards; done
```
