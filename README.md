# Connect

Team chat + task management for companies, with a lead-intake module. Built for **JD Fusion** first, multi-tenant from day one. No audio/video calls.

- Web: app.jdconnect.in · Desktop (macOS/Windows/Linux) · Mobile (Android, then iOS)
- Design canvas (all screens): see `design/` — boards are `.dc.html` files plus `canvas.json`
- Design tokens: `packages/tokens/` (`tokens.json`, `tokens.css`, `tailwind-preset.cjs`)

## Project layout
- `apps/web` — Next.js web app (port 3000, health check at `/api/health`)
- `apps/realtime` — Socket.IO live-chat server (port 4001, health check at `/health`)
- `apps/worker` — background jobs (BullMQ on Redis)
- `packages/shared` — code shared by all three (event names, types)
- `packages/tokens` — design tokens, wired into Tailwind in `apps/web`

## Run it on your computer
Needs Node 22, pnpm and Docker Desktop.
```
pnpm install
cp .env.example .env        # first time only
pnpm services:up            # starts Postgres + Redis in Docker
pnpm dev                    # starts web, realtime and worker
```
Open http://localhost:3000. Stop with Ctrl+C, then `pnpm services:down`.

Other commands: `pnpm build` (build everything), `pnpm typecheck` (check for code errors).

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
