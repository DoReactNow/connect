# Connect — instructions for Claude Code

## What this is
Connect (jdconnect.in): team chat + task management + lead intake. Built for **JD Fusion** (customer #1) by Amit Srivastav. Multi-tenant SaaS from day one; Indian market first. **No audio/video calls.**

## How to work with Amit
- Proceed **one step at a time**: present the step, do it, then **ask for confirmation before the next step**.
- Don't change later steps until the current one is confirmed complete; keep changes to finished steps minimal.
- Amit builds with AI and isn't a developer: explain what you did and how to check it in plain language; give exact commands to run.
- Never commit secrets (.env, API keys, passwords). Use `.env.example` for placeholders.

## Where things are
- **START HERE (2026-12-13): `docs/NEXT_TASK.md`** — store launch. Web, Windows and Mac are live; iPhone and Android are in review at Apple and Google. Plans: `docs/APP_STORE.md`, `docs/GOOGLE_PLAY.md`, `docs/MAC_APP.md`.
- **Now (from 2026-11-26):** one-month **office trial** (whole JD Fusion office on the web, phone and desktop apps); the store submissions were brought forward to 2026-12-12 — `docs/PUBLIC_LAUNCH.md`, `docs/NEXT_TASK.md`. Latest decisions R3-8 … R3-11 (delete channels, full names, sign-up / Get started, work emails only, delete user); emails use one branded layout (`packages/shared/src/email.ts`, sender always "JD Connect"; the product name shown everywhere is "JD Connect" since 2026-12-11). What Amit still has to do: `docs/NEEDS_AMIT.md` → "Office trial".
- **Round 3 (2026-11-26, deployed):** Lead access (Settings → Lead access, R3-1, `docs/LEAD_VISIBILITY_PLAN.md`), QA round 3 fixes (`docs/QA_ROUND3_2026-11-25.md`), platform dashboard `/platform` (R3-2), desktop fuses (R3-3). Competitor comparison: `docs/COMPARE_TEAMS_SLACK_CLIQ.md`.
- **Start here (as of 2026-11-25):** all phases 0–6 are built and live. `docs/NEEDS_AMIT.md` = what's waiting on Amit (decisions, accounts, keys). `docs/UI_AUDIT.md` = the full board-vs-app audit; everything in it was fixed and published 2026-11-25 except items needing Amit's decision (Follow-up lead status, Busy/Invisible, Client role, Schedule send, Polls, Appearance density/accent/text size/language, file-download rules, SSO) and "Recent photos" in the phone attach menu (needs a new native phone build). Phone push works on iPhone + Android (tested 2026-11-25). Desktop: GitHub builds the Windows `.exe` and Linux `.deb` (`.github/workflows/desktop.yml`); latest copies in `builds/` (git-ignored); Mac is built, signed and published there too since 2026-12-12 (`docs/MAC_APP.md`). Phone JS changes go out with `sh apps/mobile/scripts/ota.sh "msg"` after the website deploy passes; native changes need `phone-ios.sh` / `android-apk.sh`.
- `docs/BUILD_PLAN.md` — phases 0–6. **Phases 4, 5 and 6 built and deployed 2026-11-24** — read `docs/NEEDS_AMIT.md` first, then `docs/PHASE4.md` → "Where things stand", `docs/PHASE5.md`, `docs/PHASE6.md`. Phone builds: `apps/mobile/scripts/*.sh` (same as Mr Remind; Expo project `@doreactnow/connect`, Android key in `~/connect-keys`). Demo seed for testing every feature: `pnpm db:seed` (local only); remove with `pnpm --filter @connect/db seed --remove-demo`. Before that: **Phase 3 — Tasks + IP access**, built and live 2026-11-24 (`docs/PHASE3.md`, D08–D10); 3.12 pilot running 2026-11-24 → 2026-12-08. Next phase only after the pilot. Phase 2 chat live, pilot week 2026-11-24 → 2026-12-01 (`docs/PHASE2.md`). Phase 1 pilot runs to 2026-12-08. Phase 1 — Leads, built and live (see `docs/PHASE1.md`, `docs/LEAD_SYNC_API.md`; Phase 0 complete). All three sites connected (2026-11-24); pilot (1.11) next. The three site repos are siblings of this folder (`../junkyard_v2/junkyardgold`, `../tagore_fusion`, `../UsedEngineTransmission/web`); pushing their `main` deploys to production — get Amit's go-ahead first.
- `docs/DECISIONS.md` — decisions already made; don't re-open them without asking.
- `docs/STACK.md` — proposed stack; **step 0.2 = confirm it with Amit before scaffolding.**
- `design/boards/*.dc.html` — every screen (source of truth for UI). `design/generator/` regenerates them.
- `packages/tokens/` — colours, type, spacing as `tokens.json`, `tokens.css`, `tailwind-preset.cjs`. Use these; don't hard-code colours.

## Decisions to respect
- Sign-in: email + password or email code (no SMS/WhatsApp), Google, Microsoft (D12). No password sign-up.
- No imports from Zoho Cliq/Slack; start fresh with seed data.
- Leads module (Phase 1) is switched on per org — JD Fusion only for now. Sources: junkyardgold.com, tagorefusion.com, usedenginetransmission.com via form webhook + email backup; round-robin to selected on-shift sales staff; 15-min first-reply limit then reassign + alert admin; two-way sync with each site's dashboard (Connect wins on conflict).
- Sales team works night shift (IST) on US leads.
- Deployment target: Amit's Hostinger VPS with Docker + Traefik.
- **jdconnect.in + www = Connect's public website since 2026-12-22**; the app stays on `app.jdconnect.in` (rules: `apps/web/src/lib/site/hosts.ts`). Zulip and the HRM (`api`, `hrm`) were deleted the same day; their backup is on **another server, 82.29.165.21, which also hosts other live sites of Amit's — never reset it** (`DEPLOY.md` → Moving off Zulip). VPS names are prefixed `connect-app` (`/opt/connect-app`).
