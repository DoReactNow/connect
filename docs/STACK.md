# Proposed stack — Phase 0 (awaiting confirmation)

Status: **proposal**. Nothing is scaffolded until this is confirmed.

## Recommended: self-hosted on the existing Hostinger VPS (Docker + Traefik)

| Layer | Choice | Why |
|---|---|---|
| Repo | pnpm monorepo + Turborepo | web, realtime server, workers and shared packages in one place |
| Web app | Next.js (App Router) + TypeScript + Tailwind (tokens preset) | one codebase for web and the desktop shell later |
| Database | PostgreSQL 16 + Drizzle ORM | every row carries `org_id`; Postgres row-level security as a second guard |
| Auth | Better Auth (email code, Google, Microsoft, organisations plugin) | multi-org + roles without building auth by hand |
| Realtime | Node service with Socket.IO + Redis adapter | messages, typing, presence |
| Jobs | Redis + BullMQ | lead time limits / reassignment, reminders, email digests |
| Files | MinIO (S3-compatible) on the VPS | swap to Cloudflare R2 or S3 later without code changes |
| Email | SMTP provider (Amazon SES / Resend / Hostinger SMTP) | sign-in codes, invites, digests |
| Push | Web Push now; FCM/APNs in Phase 4 | desktop/browser notifications first |
| CI/CD | GitHub Actions → Docker images → VPS | deploy on merge to `main` |
| Mobile (Phase 4) | Expo (React Native) | shares TypeScript types and API client |
| Desktop (Phase 6) | Tauri or Electron wrapping the web app | decide in Phase 6 |

## Alternative: Supabase (hosted)
Auth, Postgres + RLS, realtime and storage in one service. Faster to start and fewer moving parts to run; trade-offs are vendor lock-in, monthly cost as usage grows, and data hosted outside your VPS.

## Decisions needed
1. Self-hosted (recommended) or Supabase.
2. Email provider for sign-in codes.
3. Staff email domain for JD Fusion.
