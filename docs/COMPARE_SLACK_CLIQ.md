# Connect vs Slack vs Zoho Cliq — what's missing and what to build next

_Checked 2026-11-25. Connect was checked in its own code. Cliq's desktop app (v1.8.6, installed in /Applications) was read with REA, a tool that inspects installed apps without running them. Slack isn't installed on this Mac, so its features come from Slack's and Zoho's public release notes ([Slack feature drops](https://slack.com/releases), [Cliq 7.0](https://help.zoho.com/portal/en/community/topic/zoho-cliq-7-0-whats-new-in-zoho-cliq-for-2026)) plus general product knowledge._

Key: ✅ has it · 🟡 partial · ❌ missing · ⛔ left out on purpose (an earlier decision)

---

## 0. Fix first: phone keyboard covers the message box (Android)

This is the bug in your screenshot. It is confirmed in the code:

- `apps/mobile/src/app/chat/[id].tsx:155`: the "move the screen up when the keyboard opens" helper is switched on for iPhone only. On Android it does nothing.
- `apps/mobile/android/gradle.properties:53` (`edgeToEdgeEnabled=true`): with this on, newer Android versions also stop shrinking the screen on their own when the keyboard opens. So nothing lifts the message box, and the keyboard sits on top of it.
- The same problem is in the thread, task, lead and sign-in screens, and in the New task and Status sheets (`components/sheet-frame.tsx:41`).

**Fix:** use one keyboard handler that works on both phones (`react-native-keyboard-controller`, or `behavior="padding"` on Android too), apply it to every screen that has a text box, and test on a real Android phone. This is a phone JavaScript change, so it can go out as an over-the-air update without a new build. Exception: if we pick `react-native-keyboard-controller`, it adds native code and needs a new APK/iOS build.

---

## 1. Feature comparison

### Messaging

| Feature | Slack | Cliq | Connect web/desktop | Connect phone |
|---|---|---|---|---|
| Channels (public/private), DMs | ✅ | ✅ | ✅ | 🟡 can't create, browse or join channels |
| Group DMs | ✅ | ✅ | ✅ | 🟡 can only start 1:1 chats |
| Threads + "also send to channel" | ✅ | ✅ | ✅ | ✅ |
| Reactions | ✅ full picker + custom emoji | ✅ + custom | 🟡 30 fixed emoji | 🟡 same |
| Edit / delete | ✅ | ✅ + edit history | ✅ | ✅ |
| @here / @channel | ✅ | ✅ | ✅ | 🟡 not in the mention picker |
| User groups (@sales-night) | ✅ | ✅ | ❌ (Teams exist but can't be @mentioned) | ❌ |
| Formatting, code blocks | ✅ | ✅ | ✅ | 🟡 shows bold only; links can't be tapped |
| Link previews | ✅ | ✅ | ✅ | ❌ |
| Quote reply | ✅ | ✅ | ✅ | ❌ |
| Forward / share a message | ✅ | ✅ | ❌ | ❌ |
| Save for later / star / bookmarks | ✅ "Later" tab | ✅ star + folders | ❌ | ❌ |
| Mark as unread | ✅ | ✅ | ❌ | ❌ |
| Scheduled send | ✅ | ✅ | ❌ (waiting on Amit) | ❌ |
| Remind me about a message | ✅ | ✅ | ✅ | ✅ |
| Drafts list (synced across devices) | ✅ | ✅ | 🟡 per browser only | ❌ |
| Polls | 🟡 via apps | ✅ built in | ❌ (waiting on Amit) | ❌ |
| Voice notes / video clips | ✅ clips | ✅ | ❌ | ❌ |
| Slash commands | ✅ many + app commands | ✅ many + custom | 🟡 `/task` only | ❌ |
| Search with filters | ✅ | ✅ | ✅ | ❌ searches chat names only |
| Mute a chat | ✅ | ✅ | ✅ | 🟡 no button |
| Custom sidebar sections / folders | ✅ | ✅ | ❌ | ❌ |
| Notes / canvases / lists | ✅ canvases + lists | 🟡 notes | ❌ (tasks fill most of this) | ❌ |
| Huddles / calls | ✅ | ✅ | ⛔ no calls (R15) | ⛔ |
| Shared channels with other companies | ✅ Slack Connect | ✅ | ❌ | ❌ |
| Guests | ✅ | ✅ | 🟡 role exists, no invite flow | 🟡 |
| AI: catch-up/thread summaries, writing help | ✅ Slackbot agent | ✅ Zia, 7.0 agents | ❌ | ❌ |
| Translate a message | 🟡 apps | ✅ | ❌ | ❌ |

### Work beyond chat

| Feature | Slack | Cliq | Connect |
|---|---|---|---|
| Tasks with board/list/calendar, subtasks, recurrence, automations | 🟡 Lists (simpler) | ❌ (sends you to Zoho Projects) | ✅ **better than both** (web); phone has list + detail only |
| Task from message, task cards in chat | 🟡 | 🟡 via extension | ✅ |
| Lead intake from websites, round-robin, 15-min first-reply timer | ❌ (needs Salesforce) | ❌ (needs Zoho CRM) | ✅ **only Connect has this built in** |
| Workflow builder (no-code automations across chat) | ✅ | ✅ | 🟡 task automations only |
| Bots / app platform / marketplace | ✅ huge | ✅ Deluge bots, widgets | 🟡 webhooks + REST API; marketplace is "Coming soon" |
| MCP server (connect AI agents like Claude) | ✅ | ✅ (Feb 2026) | ❌ |
| Attendance / check-in for shifts | ❌ | ✅ remote work check-in | 🟡 lead "on shift" availability only |

### Admin and security

| Feature | Slack | Cliq | Connect |
|---|---|---|---|
| Email code, Google, Microsoft sign-in, 2FA | ✅ | ✅ | ✅ |
| SSO (SAML) | ✅ paid | ✅ | ❌ |
| IP allow-list | ✅ enterprise | ✅ | ✅ (cheaper plan than Slack's) |
| Audit log | ✅ enterprise | ✅ | ✅ |
| Custom roles | ✅ | ✅ | ❌ fixed 5 roles |
| Message retention rules | ✅ | ✅ | ⛔ keep forever (D07) |
| Full workspace export | ✅ | ✅ | ❌ (leads/audit CSV only) |
| File limits | 1 GB | ~1 GB | 🟡 2 MB by choice (D07); photos are shrunk automatically on phone and web |

### Platform-specific

| Feature | Slack | Cliq | Connect web | Connect phone | Connect desktop |
|---|---|---|---|---|---|
| Push with reply from the notification | ✅ | ✅ | ✅ web push | ✅ | ✅ |
| App-icon unread number | ✅ | ✅ | ✅ tab title | ❌ | ✅ |
| Works offline (read cached chats, queue sends) | ✅ | ✅ | ❌ | ❌ nothing saved on the phone | ❌ |
| Share from other apps into the app | ✅ | ✅ | – | ❌ | – |
| Phone home-screen widgets / quick actions | 🟡 | ✅ | – | ❌ | – |
| Keyboard doesn't cover the text box | ✅ | ✅ | – | ❌ **Android bug (section 0)** | – |
| Quick switcher (⌘K) | ✅ | ✅ | ✅ | – | ✅ |
| Several accounts/orgs signed in at once | ✅ | ✅ (Cliq desktop has a manage-accounts screen) | 🟡 org switcher | 🟡 | ❌ |
| Auto-Away when the computer sits idle | ✅ | ✅ (Cliq reads system idle time) | ❌ | – | ❌ |
| Start on login | ✅ | ✅ | – | – | ❌ |
| Downloads list (pause/resume/show in folder) | 🟡 | ✅ | – | – | ❌ |
| Find in page (⌘F) | ✅ | ✅ | browser's own | – | ❌ |
| Spellcheck languages + "add to dictionary" | ✅ | ✅ | browser's own | phone's own | 🟡 on, no language choice |
| Always-on-top "sticky" notification popup | ❌ | ✅ | – | – | 🟡 keep-on-top pop-out window |
| Mac build | ✅ | ✅ | – | – | ❌ needs Apple Developer ID |
| Signed Windows build (no SmartScreen warning) | ✅ | ✅ | – | – | ❌ unsigned |
| Languages (Hindi etc.) | ✅ | ✅ 50+ | ❌ English only | ❌ | ❌ |

---

## 2. Where Connect already wins (keep these up front)

1. **Leads built in.** Website form → round-robin to on-shift sales staff → 15-minute timer → reassign + alert. Slack and Cliq both need a paid CRM for this.
2. **Real tasks inside chat.** Board/calendar views, reviewer step, recurring tasks, automations, manager dashboard. Slack Lists and Cliq can't match this without another product.
3. **Built for an Indian night-shift team.** IST shifts, Razorpay/INR billing, IP rules without an enterprise plan.
4. **Simpler.** No calls and no app clutter, so it's easier to train sales staff.

## 3. Where Connect can be *better*, not just equal

- **Lead-aware chat:** when a lead is assigned, open a lead thread automatically with the timer showing in chat. Nobody else has this.
- **"Catch me up" for the night shift:** one screen at shift start showing unread mentions, leads waiting, and tasks due tonight. Slack's version needs AI credits; Connect can do it with plain rules first.
- **Shift check-in tied to round-robin:** check in, and you start getting leads. Cliq has check-in but it isn't linked to leads.
- **Fair-price AI summaries** (optional, later): thread and lead-conversation summaries using Claude.

---

## 4. Suggested build order

**Now: bugs and basics (mostly phone)**
1. Android keyboard fix on every screen (section 0).
2. Phone: create/browse/join channels, start group DMs, mute button, message search.
3. Phone: tappable links, code blocks, link previews, quote reply.
4. ~~Raise the 2 MB file limit~~ — Amit kept 2 MB (2026-11-25); the website now shrinks big photos before upload, like the phone.
5. Phone app-icon unread number.

**Next: everyday features people expect from Slack/Cliq**
6. Forward message, Save for later / star, Mark as unread.
7. User groups you can @mention (e.g. @night-sales).
8. Custom sidebar sections.
9. Drafts saved to the server, so they follow you across devices.
10. Full emoji picker.
11. Desktop: auto-Away when idle, start on login, ⌘F find, downloads list.
12. Phone: share into Connect from other apps; keep recent chats on the phone so they open offline.

**Needs Amit's decision first (already on the waiting list)**
- Scheduled send, polls, Busy/Invisible status, Follow-up lead status, appearance options, languages (Hindi).

**Later**
- Bot/app platform + MCP server, workflow builder for chat, SSO, custom roles, full export, shared channels with clients, voice notes, signed Windows build + Mac build, AI summaries.

**Not planned (decided earlier)**
- Calls/huddles (R15), importing from Slack/Cliq (R05), message retention limits (D07).

---

## 5. How this was checked, and limits

- **Connect:** every ✅/🟡/❌ for Connect comes from the code (routes, screens, database tables), not just the docs.
- **Cliq desktop:** the installed app's code was read with REA without running it. That showed its desktop extras: manage-accounts screen, downloads list, spellcheck dictionary, idle detection, sticky notification window, dock badge and bounce, auto-update toggle. Most of Cliq's chat features load from Zoho's website inside the app, so those rows are based on Zoho's public pages, not code.
- **Slack:** not installed here, and nothing was downloaded. Slack rows are based on Slack's public release notes and general product knowledge. Plan limits (free vs paid) are not checked row by row.
