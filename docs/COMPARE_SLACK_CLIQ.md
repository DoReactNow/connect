# Connect vs Slack vs Zoho Cliq — round 2 (25 Nov 2026)

Round 1 (earlier today) listed the gaps; most "everyday" ones are now built (forward, save for later, mark unread,
@team mentions, sections, synced drafts, emoji picker, phone channels/search/links/previews, desktop extras).
This round asks a harder question: **would a paying customer comparing us side by side with Slack or Cliq think
Connect is a big-brand product?** Short answer: the features are close, the *finish* isn't yet.

How this was checked: REA read the installed Cliq desktop app (v1.8.6, 144 desktop features by name); official
Slack/Cliq pages and changelogs (2025–26) were read; every Connect screen was tested on iPhone and in a browser
(which is also the Mac/Windows app) with the demo data; all 91 automatic tests were run; the code of both apps was
read for quality problems. Android was not hand-tested this round (same code as iPhone).

---

## A. Bugs found in this pass (to fix first)

| # | Platform | What you see | Severity |
|---|---|---|---|
| 1 | Mac / Windows app | **Auto-update can't work**: the update address on the server returns "not found", so installed desktop apps never update | High |
| 2 | Website + desktop | Opening a deleted chat / old link shows an unbranded "404" in white text on a light page — almost invisible, no way back. There's no branded error page or loading screen anywhere | High |
| 3 | Website + desktop | At 1024 px wide (half a laptop screen, iPad, smallest desktop window) the chat is cut off on the right — Send button and header icons hidden | High |
| 4 | Website + desktop | 24 actions use the browser's grey pop-ups ("app.jdconnect.in says…") — Delete message, Insert link, New section, error alerts | High (looks unfinished) |
| 5 | Website | Many failures are silent (no message): finishing a task, pinning, "mark all read" | Medium |
| 6 | Phone | Every list screen is blank while loading (no grey placeholder rows); task and lead screens are empty white for a moment | Medium |
| 7 | Phone | Home says "Nothing needs you 🎉" and Activity "You're all caught up" when they actually **failed to load** (e.g. no signal) — misleading for sales staff | High |
| 8 | Phone | Raw errors like "Request failed (500)" / "Failed" shown to users | Medium |
| 9 | Phone | Chats says "No conversations yet" under real chats if all your chats are in your own sections | Low |
| 10 | Website + desktop | A settings switch that fails crashes to an error page | Medium |
| 11 | Website | Task panel inside a chat can stay on "Loading…" until you reload | Low |
| 12 | Website Settings | General page looks like a developer page: raw audit codes, "ANTHROPIC_API_KEY is missing", a locked "Calls" switch (calls are out by decision), "CONNECT_IP_RULES_OFF=1" text on Access page | Medium |
| 13 | Website Settings | Several settings pages always show India time, even for people who chose a US time zone | Low |
| 14 | Phone | Home "Needs you" shows only a time ("11:52 PM") — confusing across midnight on night shift; chat list uses the phone's clock zone and "Yest." | Low |
| 15 | Phone | The round compose button covers the time on the last chat rows; 1-to-1 chat previews repeat the name ("Karan: …") | Low |
| 16 | Both | Emoji used as icons (🔕 muted, 🔒 private, 🎉 in empty states) instead of the app's icon set | Low |
| 17 | Both | Different names: iPhone button "New message" opens a screen called "New chat"; quick-reaction emoji differ between web and phone | Low |
| 18 | Phone | Offline banner sits on top of the screen titles and their buttons | Low |
| 19 | Phone | Accessibility: online/away shown by colour only; some buttons smaller than Apple's 44 pt minimum | Low |
| 20 | Onboarding | Step 3 says Windows is "Coming soon" though the Windows app exists | Low |
| 21 | Phone | One new message makes the phone reload 4 lists at once; long lists aren't optimised — slow on busy nights / mobile data | Medium |

Checked and working: sign-in, Home, Needs you (mentions-only), Activity and the bell (fixed this morning), chats,
threads, send/edit/react/forward/save/remind, search (full results with filters), sections, drafts, emoji picker,
tasks (quick add, review, comments, board), leads (filters, status, notes, history), dark mode on both platforms,
setup checklist, every Settings page loads, all 91 automatic tests pass.

---

## B. Feature comparison (what's still missing)

✅ have it · 🟡 partly · ❌ missing · ⛔ decided not to build

### Messaging
| Feature | Slack | Cliq | Connect |
|---|---|---|---|
| Threads, reactions, edit/delete, mentions, @team, forward, save, mark unread, reminders, quote reply, link previews, pins, sections, synced drafts, full emoji | ✅ | ✅ | ✅ web + phone |
| Edit history ("see what changed") | 🟡 | ✅ | ❌ |
| Scheduled send | ✅ | ✅ | ❌ waiting on Amit |
| Polls | apps only | apps only | ❌ waiting on Amit — **chance to beat both with a built-in one** |
| Voice notes / video clips (with transcript) | ✅ | ✅ | ❌ |
| GIFs | ✅ | ✅ | ❌ |
| Custom emoji (company logo etc.) | ✅ | ✅ paid | ❌ |
| Translate a message | 🟡 AI plans | ✅ 75 languages | ❌ |
| Slash commands | ✅ | ✅ | 🟡 `/task` only |
| Channel bookmarks / tabs (links pinned at the top) | ✅ | ✅ | 🟡 Messages / Tasks / Files / Pins tabs, no custom links |
| Canvases / shared notes | ✅ | 🟡 sheets | ❌ (tasks cover most of it) |
| Named group DMs | ✅ | ? | 🟡 groups show member names |
| Hashtags | ❌ | ✅ new | ❌ |

### Finding things and moving around
| Feature | Slack | Cliq | Connect |
|---|---|---|---|
| Quick switcher shows matches as you type | ✅ | ✅ | ❌ shows only "See all results" |
| Keyboard shortcuts | ✅ dozens + ⌘/ list | ✅ customisable | 🟡 4 (⌘K, ⌘⇧S, ⌘⇧P, T) — missing ↑ edit last, ⌥↑↓ switch chat, ⌘⇧A unreads, Esc mark read, ⌘/ list |
| "All unreads" view | ✅ | ✅ | 🟡 Unread filter only |
| Split view / pop out a chat | ✅ | ? | 🟡 desktop pop-out window |
| Focus mode / hide sidebar | ✅ | 🟡 | ❌ |
| Jump to a message from search on phone | ✅ | ✅ | ❌ opens chat at the newest message |

### Status, profile, notifications
| Feature | Slack | Cliq | Connect |
|---|---|---|---|
| Busy / Invisible | 🟡 | ✅ | ❌ waiting on Amit |
| Out-of-office auto-reply | ? | ✅ new | ❌ |
| Scheduled status | ✅ new | ? | ❌ |
| Quiet hours set on the phone | ✅ | ✅ | ❌ website only |
| VIP people / custom sounds | ✅ | ? | ❌ |
| Shift check-in / check-out | ❌ | ✅ | 🟡 lead "on shift" only — **link check-in to lead round-robin to beat Cliq** |

### Files
| Feature | Slack | Cliq | Connect |
|---|---|---|---|
| File size | 1 GB | 1 GB | ⛔ 2 MB (D07, photos shrunk automatically) |
| PDF / document preview inside the app | ✅ | ✅ (Cliq desktop ships a PDF viewer) | ❌ downloads instead |
| Image editing / annotate before sending | 🟡 phone | 🟡 | ❌ |

### AI (both competitors charge extra)
| Feature | Slack | Cliq | Connect |
|---|---|---|---|
| Thread / channel / unread summaries | 🟡 Business+ | 🟡 Pro+ | 🟡 "Catch me up" exists if the AI key is set (it isn't on the server) |
| Writing help, search answers, agents | 🟡 | 🟡 | ❌ |
| MCP server (let Claude/ChatGPT use Connect) | ✅ | ✅ | ❌ |

### Admin and security
| Feature | Slack | Cliq | Connect |
|---|---|---|---|
| SSO (SAML) | 🟡 paid | ✅ | ❌ |
| Custom roles | 🟡 | 🟡 | ❌ fixed roles |
| Full workspace export | ✅ | ✅ | ❌ |
| Shared channels with clients / other companies | ✅ | 🟡 | ❌ (Client role waiting on Amit) |
| Passkeys | ✅ new | ? | ❌ |
| IP rules, audit log, 2FA, India-friendly billing | 🟡 Enterprise | 🟡 | ✅ **cheaper tier than both** |

### Phone
| Feature | Slack | Cliq | Connect |
|---|---|---|---|
| Share into Connect from other apps (photo, PDF) | ✅ | ✅ | ❌ |
| Home-screen widgets, Siri / Shortcuts | ? | ✅ | ❌ |
| Biometric app lock | ? | ✅ | ✅ |
| Opens offline (cached chats), sends when back online | ✅ | ✅ | ❌ |
| Placeholder rows while loading | ✅ | ✅ | ❌ (bug 6) |
| Apple Watch | ❌ | ✅ | ❌ |

### Desktop (REA on Cliq desktop vs our app)
| Feature | Cliq desktop | Connect desktop |
|---|---|---|
| Auto-update | ✅ with an update window | 🟡 built in, but **server feed missing** (bug 1) |
| Several accounts side by side (tabs, "manage accounts") | ✅ | ❌ org switcher only |
| Right-click spelling fixes, "add to dictionary", choose spellcheck languages | ✅ | ❌ underlines only |
| Offline / service-down screens | ✅ | ✅ |
| Downloads manager, find in page, open at login, idle away, tray/dock badge | ✅ | ✅ |
| Built-in PDF / file preview | ✅ | ❌ |
| Always-on-top notification popup | ✅ | 🟡 keep-on-top window |
| Mac build | ✅ | 🟡 for your Mac only (needs Apple Developer ID) |
| Signed Windows build (no SmartScreen warning) | ✅ | ❌ |

### Languages
Slack 9, Cliq 36+ (translation 75). Connect: English only — Hindi is waiting on Amit.

---

## C. Where Connect already wins (put these in sales material)
1. **Leads built in** — website form → round-robin → 15-minute timer → reassign. Both others need a paid CRM.
2. **Real tasks in chat** — board, calendar, reviewer step, automations, manager dashboard.
3. **Night-shift aware** — "Needs you" that only shows unopened mentions, India billing, IP rules without an enterprise plan.
4. **Simple** — no calls or app clutter; quicker to train sales staff.

---

## D. Suggested order (one step at a time, each published before the next)

**Step 1 — "Looks like a big brand" polish (no new features, 1–2 days)**
Bugs 1–21 above: branded error/404/loading pages, our own pop-ups instead of browser ones, one toast for every
action, 1024 px layout, phone placeholder rows and honest "couldn't load" states, friendly error text, settings
clean-up, icons instead of emoji, consistent words, desktop update feed, right-click spelling fixes.

**Step 2 — Speed and keyboard**
Quick switcher with live results; Slack-style shortcuts + ⌘/ list; phone opens instantly from cache and works
offline; fewer reloads per message; phone search/saved jump to the exact message.

**Step 3 — Everyday features still missing**
Edit history, GIFs, custom emoji, voice notes, PDF/file preview, channel bookmarks, share-into-Connect on phone,
quiet hours on phone, out-of-office.

**Step 4 — Needs Amit's decision (already on the waiting list)**
Scheduled send, polls, Busy/Invisible, Client role / shared channels, Hindi, appearance options, AI key on the server.

**Step 5 — Later**
SSO, custom roles, full export, MCP server, multiple accounts on desktop, widgets, signed Windows + Mac store builds.

**Not planned:** calls/huddles (R15), importing from Slack/Cliq (R05), retention limits / bigger files (D07).
