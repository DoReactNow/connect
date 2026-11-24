# Phase 2 — Core chat: step checklist

Replaces Zoho Cliq for JD Fusion. Runs while the Phase 1 pilot continues (Amit's choice, 2026-11-24).

**Done when:** JD Fusion runs one full week on Connect instead of Zoho Cliq.
Zulip on jdconnect.in is not touched (decision D01).

## Decisions (Amit, 2026-11-24)

1. **Message history**: kept forever (no automatic deletion).
2. **File size limit**: 2 MB per file (images, PDFs, documents).
3. **File storage**: on the VPS for now (a Docker volume next to Connect). Files go through one storage layer, so
   moving to cloud storage (e.g. Cloudflare R2) when Connect opens to other companies only changes settings.

Related choices (Claude, because the VPS is short on memory — see DEPLOY.md):
- **Search** uses Postgres's built-in full-text search instead of a separate search server (Meilisearch). Can be
  swapped later if it gets slow.
- **No MinIO** on the VPS for now; files are plain files on a volume, served only to signed-in members.

## Steps

- [x] **2.1 Chat data model + tenant guard**: conversations (public channel, private channel, DM, group), members
  with roles and per-person settings (muted, last read), messages (text, system, card kinds; edits; soft delete),
  threads (reply-to), reactions, mentions, pins, attachments. Row-level security like the leads tables.
  Seed: `#general` and `#sales` for JD Fusion; demo conversations for local development.
- [x] **2.2 Realtime protocol**: `message.new / edited / deleted`, `reaction.*`, `typing`, `read`, `presence.*` on
  the existing Socket.IO server; rooms per conversation; catch-up after reconnect; nothing lost if a tab sleeps.
- [x] **2.3 Chat screens** (design `Main`, `Messages`): conversation list (Unread, Mentions, Threads, Pinned;
  Channels, Direct messages, Groups), message pane with grouping, day dividers, "new messages" line, composer
  (Enter to send, Shift+Enter new line, @mention autocomplete, emoji, simple formatting), channel header with
  Messages / Files / Pins tabs, details panel. Light/dark and comfortable/compact.
- [x] **2.4 Threads, reactions, edits, deletes, mentions** (design `Thread`): thread panel, "4 replies · last reply
  2h ago", edit within any time (shows "edited"), delete (shows "message deleted"), @person / @channel /
  @here; mentions notify (bell + push).
- [x] **2.5 Files and images**: drag-drop / paste / pick, 2 MB limit with a clear message, image previews, file
  cards, Files tab per conversation. Stored on the VPS volume, only downloadable by members of that conversation.
  Link previews for pasted URLs (title, description, image), fetched safely by the server.
- [x] **2.6 Presence + status**: online / away (idle) / do not disturb / offline, custom status text with expiry,
  typing indicator, read tick on your latest message only.
- [x] **2.7 Search + ⌘K palette** (designs `SearchPalette`, `SearchResults`): jump to people/channels; search
  messages and files with filters (from, in, date, has file, mentions me); "Jump to message".
- [x] **2.8 Notification settings + Do-not-disturb schedule** (design `SetNotifications`): per type (DMs,
  mentions, thread replies, keywords) × where (desktop, email); DND hours in IST; per-conversation mute; Activity
  feed (design `Activity`).
- [x] **2.9 Desktop app as an installable web app (PWA)**: install button, app icon, opens in its own window, badge
  count, desktop notifications (already working).
- [x] **2.10 Admin**: create/archive channels, add/remove people, default channels for new members, who can create
  channels; audit log entries.
- [~] **2.11 Pilot week** — **running 2026-11-24 → 2026-12-01.** JD Fusion uses Connect instead of Cliq for all team chat.
  Daily: everyone signed in, desktop notifications on, nothing posted in Cliq. Note problems in #general (or tell Claude).
  Phase 2 is done when the week passes with the team working in Connect only.

## Not in Phase 2
Calls (decision: no calls), message import from Cliq/Slack (decision R05), AI summaries (Phase 6), mobile apps
(Phase 4 — the web app works on phones meanwhile).

## Built (2026-11-24) — where things are

| Piece | Where |
|---|---|
| Chat tables + tenant guard + search column | `packages/db/src/schema/chat.ts`, migrations `0004`–`0005` |
| Send / edit / delete / react / pin / read / threads / mentions / notification rules | `packages/db/src/chat/core.ts` |
| Live updates, typing rooms, online/idle presence | `apps/realtime/src/index.ts` (+ `RealtimeEvent` in `packages/shared`) |
| Chat screens (list, conversation, thread, files, pins, details, dialogs) | `apps/web/src/components/chat/*`, `apps/web/src/app/(app)/chat/*` |
| Uploads (≤ 2 MB, type-checked) and downloads (members only) | `apps/web/src/app/api/chat/files/*`, `apps/web/src/lib/storage.ts` (volume `files` → `/data/files`, backed up daily) |
| Link previews (safe fetch), DND-aware pushes, missed-mention emails | `apps/worker/src/unfurl.ts`, `apps/worker/src/index.ts` |
| Search + ⌘K | `apps/web/src/app/api/chat/search`, `components/chat/search-view.tsx`, `components/command-palette.tsx` |
| Notifications settings, DND, Activity feed | `settings/notifications`, `activity` |
| Status (available / away / DND + custom text) | account menu → `components/status-menu.tsx` |
| Installable app (PWA) | `app/manifest.ts`, `public/icon-*.png`, `public/sw.js`, account menu → “Install Connect” |
| Channel admin, default channels, who can create channels | channel details panel; Settings → Chat |
| Tests | `packages/db/test/chat.test.ts` (+ lead tests), run in CI |

Notes:
- `#general` and `#sales` are default channels for JD Fusion (everyone joins automatically).
- Typing and presence only travel through the live server; a person can only join the typing room of a conversation
  they can read (short-lived signed token from the web app).
- While Connect is open and in front, the desktop shows Connect’s own pop-up instead of a system notification (except
  lead alerts). Do-not-disturb (schedule or status) holds desktop pushes for chat, never for lead alerts.
- Files: images, PDF, Office documents, text/CSV, ZIP. SVG/HTML are refused (they can run code). Images and PDFs
  must really be what they claim to be.
