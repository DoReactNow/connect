# Phase 0 — Foundations: step checklist

One step at a time; each step is confirmed before the next.

- [x] **0.1 Repository** — design boards, generator, tokens, plan, decisions, CLAUDE.md (pushed to GitHub: DoReactNow/connect)
- [x] **0.2 Stack confirmed** — self-hosted, see `STACK.md`; email: Gmail SMTP, staff domain: jdfusion.in
- [x] **0.3 Monorepo scaffold** (web, realtime, worker, shared packages) + tokens wired into Tailwind — see README “Run it on your computer”
- [ ] 0.4 Database schema v0: organisations, users, memberships, roles, feature switches, audit log
- [ ] 0.5 Auth: email code, Google, Microsoft; org switcher
- [ ] 0.6 Notifications: in-app + Web Push; test notification
- [ ] 0.7 Docker Compose + Traefik on the VPS; CI deploy from `main`
- [ ] 0.8 Seed data: JD Fusion org, test staff, sample leads

**Done when:** Amit and 2 teammates sign in to the JD Fusion org on web and a test notification arrives on desktop.
