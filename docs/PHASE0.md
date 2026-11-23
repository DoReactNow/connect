# Phase 0 — Foundations: step checklist

One step at a time; each step is confirmed before the next.

- [x] **0.1 Repository** — design boards, generator, tokens, plan, decisions, CLAUDE.md (pushed to GitHub: DoReactNow/connect)
- [x] **0.2 Stack confirmed** — self-hosted, see `STACK.md`; email: Gmail SMTP, staff domain: jdfusion.in
- [x] **0.3 Monorepo scaffold** (web, realtime, worker, shared packages) + tokens wired into Tailwind — see README “Run it on your computer”
- [x] **0.4 Database schema v0** — organisations, users, memberships, roles, feature switches, audit log (+ notifications, push devices, leads v0). `packages/db`
- [x] **0.5 Auth** — email code (works now), Google + Microsoft (buttons appear once their keys are added), org switcher, @jdfusion.in auto-join
- [x] **0.6 Notifications** — in-app bell + live pop-up (tested), Web Push to desktop (code done; test on your own browser), test button on Home
- [x] **0.7 Docker Compose + Traefik; CI deploy** — live at https://app.jdconnect.in (2026-11-24): push to `main` → check → image → deploy to `/opt/connect-app`. Owner sign-in by email code confirmed. Zulip untouched.
- [x] **0.8 Seed data** — JD Fusion + jdfusion.in + owner; demo: 5 test staff (@connect.test), Demo Company, 6 sample leads (`pnpm db:seed`)

**Done when:** Amit and 2 teammates sign in to the JD Fusion org on web and a test notification arrives on desktop.

Status: Amit ✅ signed in as Owner on app.jdconnect.in · desktop notifications switched on ✅ · test notification on desktop ⏳ · 2 teammates ⏳

## Not in Phase 0 (noted so it isn't forgotten)
- Postgres row-level security (the “second guard” in STACK.md): every table already has `organization_id` and every query filters by it; RLS policies are added in Phase 1 together with the first tenant data that matters (leads).
- Off-site backups: daily backups exist on the VPS only — see DEPLOY.md.
- Lint (ESLint/Biome): CI runs typecheck + build + migration checks for now.
