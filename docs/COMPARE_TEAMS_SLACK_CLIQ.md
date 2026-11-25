# Connect vs Microsoft Teams, Slack and Zoho Cliq — gap analysis (25 Nov 2026)

**Who this is for:** Amit. Plain language, no code knowledge needed.

**How it was checked**
- **Connect:** the code was read on 25 Nov 2026 (latest commit `c136619`, which includes Round 2 `50994a9` and the office profile `1f83846`). The web, desktop and phone screens were confirmed from their route folders, and each feature was searched for in the code. A ✅ means the code for it exists. It does **not** mean every screen was tested by hand this round.
- **Competitors:** official pages, help centres and "what's new" posts, read on 25 Nov 2026. Sources are listed at the end, numbered like **[T1]**. Anything I couldn't confirm from a source is marked **(unverified)**. Those items come from general product knowledge and should be checked before they go into sales material.
- **Teams:** only chat and channels are compared. Meetings, calling, huddles-style features and town halls are marked ⛔ because Connect has decided not to do calls.

**Key:** ✅ has it · 🟡 partly / with a limit · ❌ missing · ⛔ excluded on purpose · 🔑 built but switched off until a key or account is added

---

## 1. Feature tables

### 1.1 Messaging
| Feature | Teams | Slack | Cliq | Connect (checked in the code) |
|---|---|---|---|---|
| Threads, reactions, edit/delete, @mentions, quote reply, forward | ✅ | ✅ | ✅ | ✅ web + phone |
| Edit history | 🟡 (unverified) | 🟡 | ✅ | ✅ (R2-4) |
| Scheduled send | ✅ | ✅ | ✅ | ✅ text only, 30 days ahead (R2-1) |
| Built-in polls | 🟡 Forms app | apps only | apps only | ✅ **built in** (R2-2) |
| Voice messages | 🟡 (unverified) | ✅ clips | ✅ | 🟡 record on web; the phone only plays them. Recording on the phone needs phone build 1.1.0 |
| Video clips / screen recording | 🟡 (unverified) | ✅ clips | ✅ | ❌ |
| GIFs | ✅ | ✅ | ✅ | 🔑 needs `GIPHY_API_KEY` |
| Custom emoji | 🟡 (unverified) | ✅ | ✅ | ✅ |
| Translate a message | ✅ (unverified) | ✅ Business+ [S5] | ✅ | 🔑 English/Hindi only, needs `ANTHROPIC_API_KEY` |
| Read receipts | ✅ | ❌ | ✅ (configurable [C6]) | ✅ "Read by N" |
| Slash commands | ✅ (unverified) | ✅ dozens | ✅ | 🟡 only `/task` |
| Channel bookmarks / pinned links | ✅ tabs | ✅ | ✅ | ✅ bookmarks bar + pins |
| Shared docs inside chat (Canvas, Loop, Sheets) | ✅ Loop [T4] | ✅ Canvas [S6] | ✅ collaborative sheets (7.0) [C2] | ❌ (tasks cover part of the need) |
| Announcement-only channels (only admins post) | ✅ (unverified) | ✅ (unverified) | ✅ (unverified) | ❌ an "announcements" channel template exists, but no setting for who can post |
| Mark as urgent / important | ✅ (unverified) | ❌ | 🟡 | ❌ for messages (tasks have a priority) |
| Hashtags | ❌ | ❌ | ✅ | ❌ |
| Drafts view | ✅ (new, Mar 2026) [T1] | ✅ | ✅ | ✅ synced drafts |
| Choose whether Enter sends or adds a new line | ✅ (new, Mar 2026) [T1] | ✅ | ✅ | ❌ (unverified, not found in the code) |

### 1.2 Channels, communities, finding things
| Feature | Teams | Slack | Cliq | Connect |
|---|---|---|---|---|
| Public/private channels, browse, archive | ✅ | ✅ | ✅ | ✅ |
| Sidebar sections / folders | ✅ | ✅ | ✅ | ✅ |
| One "Activity" inbox (mentions, threads, DMs) | ✅ | ✅ (redesigned Apr 2026) [S2] | ✅ | ✅ Activity + bell + "Needs you" |
| Followed-threads view | ✅ [T1] | ✅ | ✅ | 🟡 threads appear in Activity, with no separate "Threads" page |
| Search with filters, jump to the message | ✅ | ✅ | ✅ | ✅ web + phone |
| ⌘K quick switcher with live results | ✅ | ✅ | ✅ | ✅ |
| Keyboard shortcuts list | ✅ | ✅ | ✅ customisable | ✅ shortcuts sheet (not customisable) |
| Channels shared with another company | ✅ shared channels [T5] | ✅ Slack Connect (unverified) | 🟡 Networks [C7] | 🟡 Client role + "External" badge (R2-6). No company-to-company channels |
| Communities (Viva Engage) | ✅ [T2] | ❌ | ❌ | ❌ (not needed) |
| Labels showing whether an outside person is trusted | ✅ (new, 2026) [T1] | 🟡 | 🟡 | 🟡 "External" badge only |

### 1.3 AI
| Feature | Teams (Copilot) | Slack (Slackbot/AI) | Cliq (Zia) | Connect |
|---|---|---|---|---|
| Summarise a thread or channel | ✅ paid licence [T6] | ✅ every paid plan [S5] | ✅ on by default [C1] | 🔑 Home "Catch up" (Anthropic key not set on the server) |
| Writing help | ✅ paid | ✅ | ✅ on by default [C1] | ❌ |
| Ask a question about company chat | ✅ paid | ✅ Enterprise search [S5] | 🟡 | ❌ |
| AI agents that act (create channels, post, run workflows) | ✅ [T2] | ✅ Slackbot actions, Apr 2026 [S2] | ✅ AI agents in 7.0 [C2] | ❌ |
| MCP (let Claude/ChatGPT use the workspace) | 🟡 (unverified) | ✅ MCP client [S2] | ✅ MCP server [C1] | ✅ `/api/mcp` (R2-9), never shows DMs |
| Admin can choose the AI model | ❌ | 🟡 bring your own model for agents [S1] | ✅ Zia, Gemini, Claude… [C2] | ❌ (Anthropic only) |
| Summaries of PDFs, voice notes and images | ✅ paid | ✅ PDF reader [S2] | ✅ [C2] | ❌ |

### 1.4 Workflows, apps, integrations
| Feature | Teams | Slack | Cliq | Connect |
|---|---|---|---|---|
| No-code workflow builder | ✅ Workflows (also on phones, Apr 2026) [T2] | ✅ Workflow Builder [S6] | ✅ | 🟡 **task** automations only (Tasks → Automations). Nothing for chat or leads |
| App directory / marketplace | ✅ thousands | ✅ thousands | ✅ Zoho Marketplace [C5] | ❌ an integrations page with ~6 "Coming soon" items |
| Bot platform for developers | ✅ | ✅ Agent dev kit [S2] | ✅ Deluge + bots [C2] | 🟡 REST API, incoming/outgoing webhooks, org API keys |
| Google Drive / OneDrive files | ✅ OneDrive/SharePoint | ✅ | ✅ WorkDrive | ❌ "Coming soon" |
| Email to channel | ✅ | ✅ (unverified) | ✅ (unverified) | ❌ "Coming soon" |
| Calendar (Google/Microsoft) | ✅ | ✅ [S2] | ✅ | ❌ (task calendar view only) |
| Meet/Zoom link button (R15 suggested this instead of calls) | ⛔ native | ⛔ huddles | ⛔ native | ❌ not built |
| CRM | ✅ Dynamics | ✅ Salesforce | ✅ Zoho CRM | ✅ **Leads built in** + two-way sync with the 3 sites |

### 1.5 Lists and tasks
| Feature | Teams | Slack | Cliq | Connect |
|---|---|---|---|---|
| Task boards | ✅ Planner tab (not yet in private/shared channels [T4]) | ✅ Lists, paid plans only [S6] | 🟡 basic to-dos / Zoho Projects | ✅ board, list, calendar, projects |
| Make a task from a message | ✅ | ✅ | ✅ | ✅ `/task` + message menu |
| Reviewer / approval step | 🟡 Approvals app | 🟡 workflow | 🟡 | ✅ review step built in |
| Repeating tasks, checklists, reminders | ✅ | 🟡 | 🟡 | ✅ |
| Manager dashboard | 🟡 Planner reports | ❌ | ❌ | ✅ |

### 1.6 Admin, security, compliance
| Feature | Teams | Slack | Cliq | Connect |
|---|---|---|---|---|
| SSO (SAML/OIDC) | ✅ Entra | 🟡 Business+ and up | ✅ | ✅ owners only (R2-8), not yet tried with a real identity provider |
| 2FA, sign out other devices, session timeout | ✅ | ✅ | ✅ | ✅ |
| Passkeys | ✅ (unverified) | ✅ (unverified) | ✅ (unverified) | ❌ |
| Custom roles | ✅ (admin roles) | 🟡 | 🟡 | ✅ 10 permissions (R2-5) |
| Audit log | ✅ | 🟡 Enterprise | ✅ | ✅ |
| Restrict access by network (IP) | 🟡 Conditional Access (paid Entra) | 🟡 Enterprise | ✅ | ✅ **every plan** (D09) |
| Retention policies (auto-delete after N days) | ✅ Purview, 30-day minimum [T7] | ✅ [S3] | ✅ minimum 90 days [C3] | ❌ everything kept forever (D07) |
| Legal hold / eDiscovery | ✅ Business Premium+ [T8] | ✅ Enterprise [S3] | ✅ [C3] | 🟡 full export only (R2-7). No hold, no search-and-export |
| DLP (block card numbers etc. in chat) | 🟡 chat DLP only on E5-level plans [T8] | ✅ native + third-party [S3] | ✅ Enterprise plan [C4] | ❌ (important: checkout emails carry card numbers, D05) |
| Information barriers (team A can't message team B) | ✅ E5 (unverified) | ✅ Grid (unverified) | ❌ (unverified) | ❌ |
| Sensitivity labels | ✅ Business Premium [T8] | ❌ | ❌ | ❌ |
| Choose where data is stored (data residency) | ✅ incl. India (unverified) | 🟡 no India region found [S3] | ✅ Zoho has Indian data centres (unverified) | 🟡 one Hostinger VPS (region unverified) |
| Phone management (MDM / Intune, app policies) | ✅ Intune | ✅ Enterprise | ✅ (unverified) | 🟡 app lock only |
| Report a suspicious message | ✅ (new, Apr 2026) [T2] | 🟡 | 🟡 | ❌ |
| Full workspace export | ✅ | ✅ | ✅ | ✅ (R2-7) |

### 1.7 Phones (iPhone + Android)
| Feature | Teams | Slack | Cliq | Connect |
|---|---|---|---|---|
| Push notifications, app lock | ✅ | ✅ | ✅ | ✅ (tested on both phones 25 Nov) |
| Opens offline, queues sends | ✅ | ✅ (unverified) | ✅ | ✅ cache + outbox |
| Home-screen widgets | ❓ none found [T9] | ✅ status + lock-screen widgets [S7] | ✅ Quick Actions widget [C6] | ❌ needs phone build 1.1.0 |
| Share into the app from other apps | ✅ (unverified) | ✅ (unverified) | ✅ (unverified) | ❌ needs phone build 1.1.0 |
| Siri / Shortcuts | ✅ Siri in CarPlay [T9] | 🟡 (unverified) | ✅ Siri + Shortcuts [C6] | ❌ |
| CarPlay (reads messages aloud, replies by voice) | ✅ [T9] | ❌ (unverified) | ❌ (unverified) | ❌ |
| Apple Watch | ❌ no official app [T9] | ❌ dropped 2018 [S8] | ✅ (watchOS version unclear) [C6] | ❌ (notifications still show on the watch through iOS) |
| Voice-message recording | ✅ | ✅ | ✅ | ❌ until phone build 1.1.0 |
| Call a customer from a lead (RingCentral / dialer) | ⛔ | ⛔ | ⛔ | ✅ **unique to Connect** |

### 1.8 Desktop (Mac / Windows / Linux)
| Feature | Teams | Slack | Cliq | Connect |
|---|---|---|---|---|
| Signed installers (no security warning) | ✅ | ✅ | ✅ | ❌ unsigned on Windows. No public Mac build (needs an Apple Developer ID) |
| Real system notifications (Mac Notification Centre / Windows toast) | ✅ | ✅ | ✅ | 🟡 **in-window box only while Connect is open** (docs/NEXT_TASK.md) |
| Several accounts | ✅ | ✅ | ✅ | ✅ (R2 desktop multi-account) |
| Pop-out chat window | ✅ | ✅ | ✅ | ✅ |
| Spelling fixes, find in page, downloads, tray badge, auto-update | ✅ | ✅ | ✅ | ✅ (auto-update for Mac waits on signing) |
| Linux app | ❌ (web/PWA only, unverified) | ✅ | ✅ | ✅ `.deb` (not tested by Amit) |

### 1.9 Accessibility, language, getting started
| Feature | Teams | Slack | Cliq | Connect |
|---|---|---|---|---|
| Screen-reader labels | ✅ | ✅ | ✅ | 🟡 86 web files have labels, 42 phone files. Not audited with VoiceOver/NVDA |
| Respects "reduce motion" / high contrast | ✅ | ✅ | 🟡 | ❌ not found in the code |
| Text size, density, accent colour | ✅ | ✅ | ✅ | ✅ (R2-10) |
| Interface languages | ~40+ (unverified) | ~10 (unverified) | 30+, Hindi since 2020 [C7] | 🟡 English + Hindi. Admin pages, emails and push text are English only |
| Guided first-run (setup checklist / tour) | ✅ | ✅ | ✅ | 🟡 setup checklist + company templates, no in-app tour |

### 1.10 Price in India (per person per month, before 18% GST)
| Plan | Price | Source |
|---|---|---|
| Teams Essentials | about ₹115 yearly (secondary source) | [T10] |
| Microsoft 365 Business Basic (with Teams) | ₹170 yearly | [T10] |
| Slack Pro | US$7.25 yearly / $8.75 monthly (no official rupee price found) | [S4] |
| Slack Business+ | US$15 yearly / $18 monthly | [S4] |
| Cliq Standard / Enterprise | about ₹120 / ₹240 (partner listing, unverified) | [C8] |
| **Connect** | **placeholders ₹0 / ₹79 / ₹149 per active person** (`packages/db/src/billing/plans.ts`), Razorpay, GST invoice | code |

At the placeholder prices, Connect costs less than every paid competitor plan. You pay only for people who were active that month, and leads, tasks, IP rules, SSO and audit come in the same plan.

---

## 2. Top 25 gaps a customer would notice side by side

Ranked by how quickly a buyer comparing the products would spot the gap. Effort: **S** = hours to a day, **M** = a few days, **L** = a week or more, or it needs outside accounts or money.

| # | Gap | Who notices | Platforms | Effort |
|---|---|---|---|---|
| 1 | **Desktop notifications aren't real system banners** (they show inside the Connect window) | Everyone on the desktop app, on day one | Mac, Windows, Linux | S (already written up in docs/NEXT_TASK.md) |
| 2 | **Unsigned desktop apps.** Windows shows "Windows protected your PC" and there's no public Mac download | Anyone who installs it | Windows, Mac | M (mostly buying certificates) |
| 3 | **AI switched off.** Catch-up and Translate stay hidden until the Anthropic key is added. All three competitors now push AI hard | Buyers on a demo | All | S (add the key) → M (writing help) |
| 4 | **No phone widgets, no share-into-Connect, no voice recording on the phone** | Phone-first sales staff | iPhone, Android | M (phone build 1.1.0) |
| 5 | **Only a handful of integrations.** No Google Drive/OneDrive, no calendar, no email-to-channel, no app directory | IT and managers | All | M each. L for a directory |
| 6 | **No retention policies.** Can't auto-delete chat after N days (Cliq: 90-day minimum, Teams: 30) | Compliance-minded buyers | Admin (web) | M |
| 7 | **No DLP.** Can't block card numbers or Aadhaar/PAN in chat. Matters for JD Fusion because checkout emails carry card data (D05) | Owners, auditors | All | M (pattern rules: block or warn) |
| 8 | **No help centre, release notes or "What's new"** (section 4) | Every new admin | All | S–M |
| 9 | **No general workflow builder.** Automations exist only for tasks, not for "when a lead arrives / a message matches, do X" | Ops managers | Web | L |
| 10 | **Only one slash command** (`/task`) | Slack switchers | Web, desktop | S–M (/remind, /poll, /status, /mute, /away) |
| 11 | **No shared document or canvas** in a channel (Slack Canvas, Teams Loop, Cliq sheets) | Team leads | All | L |
| 12 | **No legal hold or eDiscovery search** (only "export everything") | Larger companies, HR disputes | Admin | M |
| 13 | **No announcement-only channels** (choose who can post) | HR / owners | All | S |
| 14 | **No company-to-company shared channels** (Slack Connect / Teams shared channels). Client role covers single guests only | Agencies, vendor work | All | L |
| 15 | **Mark a message as urgent/important** (Teams has repeat-notify urgent messages) | Night-shift managers | All | S–M |
| 16 | **No Siri/Shortcuts and no CarPlay** (Teams reads messages in the car, Cliq has Shortcuts) | iPhone users | iPhone | M |
| 17 | **Accessibility not proven.** No reduce-motion or high-contrast support, no screen-reader audit. Big buyers ask for a VPAT | Enterprise/government buyers | All | M |
| 18 | **No passkeys** (Face ID / Touch ID sign-in) | Security-minded users | Web, phones | M |
| 19 | **Hindi only partly done** (admin pages, emails and push text are English). Competitors offer 10–40 languages | Indian non-English staff | All | M (finish Hindi) → L (Tamil, Marathi, etc.) |
| 20 | **No video clips / screen recordings** | Support and training teams | Web, desktop | M |
| 21 | **No data-location statement** ("your data stays in India") and no public security page / DPDP statement | Indian buyers, IT | Website/sales | S (write it, if the VPS is in India) |
| 22 | **Enter-to-send can't be changed**, and there's no separate "Threads" page | Power users | Web, desktop | S |
| 23 | **No in-app product tour** (only a setup checklist) | New companies signing up on their own | All | S–M |
| 24 | **No phone-fleet management** (MDM/Intune, block copy-paste, block screenshots) | Companies with company phones | Phones | L |
| 25 | **Only Anthropic for AI** (Cliq lets admins choose Gemini, Claude or DeepSeek). No document or image summaries | Buyers with AI policies | All | M |

Not counted as gaps (decided): calls, huddles, meetings, town halls (R15); importing from Slack/Cliq (R05); the 2 MB file limit (D07). The file limit **will** come up in demos: Slack and Cliq allow about 1 GB (unverified for 2026). Have one sentence ready for buyers, or revisit D07 once storage moves to cloud storage such as R2.

---

## 3. Where Connect can beat all three (specific)

1. **Lead intake built in, with a stopwatch.** Website form → round-robin to on-shift staff → 15-minute first-reply timer → reassign + alert → two-way sync with the site dashboard → call the customer from the lead through RingCentral or the dialer. None of the three has this without a paid CRM plus glue code.
2. **Night-shift awareness.** Each person has their own time zone, reminders follow it, Busy/DND still receive leads, and round-robin skips Away/Out of office. **Next step to win outright:** a shift check-in/check-out (Cliq has one, but it isn't tied to sales) that starts and stops lead round-robin, plus a shift-handover summary at 6 AM IST.
3. **Built-in polls, task review step and manager dashboard** on every plan. In Slack, Lists and good AI need paid tiers. In Teams, Planner isn't in shared/private channels yet. In Cliq, polls need apps.
4. **Enterprise controls at SMB prices.** IP allow-lists, custom roles, SSO, audit log and full export are on Connect's normal plan. Slack keeps these for Business+/Enterprise. Teams needs Entra and Purview add-ons.
5. **Price and billing for India.** Rupee pricing, Razorpay/UPI, GST invoices with GSTIN, and payment only for people active that month. Slack has no official rupee price. Microsoft and Slack bill per seat whether used or not.
6. **Simplicity.** No calls, no app clutter: a sales agent is productive on day one. Teams is the opposite (an app bar Microsoft itself is decluttering [T2]).
7. **Safe AI defaults** (once the key is on). AI never reads DMs, admins switch it on, and MCP never exposes DMs. Write this up as a DPDP-friendly AI statement. Cliq and Slack turn some AI on by default [C1].
8. **Cheap wins none of them do well.** A DLP rule that blocks card numbers in lead notes and chat (Teams only has it on E5-level plans). A one-click "lead → task → reminder" flow. Hindi-first sales templates.

---

## 4. Big-brand polish — what buyers expect and whether Connect has it

| Expectation | Teams / Slack / Cliq | Connect today (checked in the code) |
|---|---|---|
| Branded error, 404 and loading pages | ✅ | ✅ (built in the polish round) |
| In-app dialogs and toasts (no browser pop-ups) | ✅ | ✅ |
| Consistent empty states with a next step | ✅ | 🟡 built page by page, with no shared design for empty screens. Worth a check on every screen |
| Placeholder rows while loading (phone) | ✅ | ✅ (phone placeholder rows) |
| Keyboard use and shortcuts sheet | ✅ | ✅ shortcuts sheet. ❌ no full keyboard-only/screen-reader audit |
| Onboarding tour / tips on first use | ✅ | 🟡 setup checklist + company templates. No tour or tips |
| **Help centre** (searchable how-to articles) | ✅ huge | ❌ only `/support` (contact page). The phone's "Help & feedback" links there |
| **Status page** (status.jdconnect.in) | ✅ | ❌ (`/api/health` exists for monitoring, nothing public) |
| **Release notes / changelog** | ✅ | ❌ |
| **"What's new" pop-up after an update** | ✅ | ❌ |
| **In-app feedback / report a problem** | ✅ | ❌ the phone shows the version number, but there's no feedback form |
| Public security / trust page (DPDP, where data lives, sub-processors) | ✅ | ❌ (privacy and terms pages exist) |
| Accessibility statement / VPAT | ✅ | ❌ |
| Signed apps on the App Store / Play Store | ✅ | 🟡 store checklist ready (`store/PUBLISH-CHECKLIST.md`), not submitted |
| Interface in local languages | ✅ | 🟡 Hindi (partial) |
| Uptime promise and support hours in the plan | ✅ | ❌ |

**Cheapest "looks like a big brand" bundle (about 2–3 days):** a small "What's new" box after each update, read from one changelog file that also feeds a public `/changelog` page; a feedback form under the ⌘K menu and You → Help that posts into a #feedback channel with the version attached; a free status page (for example Uptime Kuma, or a hosted one) at status.jdconnect.in; ~15 help articles at /help; a one-page trust page.

---

## Sources

**Microsoft Teams**
- [T1] What's new in Microsoft Teams (Microsoft Support): https://support.microsoft.com/en-us/office/d7092a6d-c896-424c-b362-a472d5f105de and March 2026 blog: https://techcommunity.microsoft.com/blog/microsoftteamsblog/what’s-new-in-microsoft-teams--march-2026/4506985
- [T2] What's new in Microsoft Teams, April 2026: https://techcommunity.microsoft.com/blog/microsoftteamsblog/whats-new-in-microsoft-teams–april-2026/4515907
- [T3] February 2026 (Copilot across chats/channels): https://techcommunity.microsoft.com/blog/microsoftteamsblog/what%E2%80%99s-new-in-microsoft-teams–february-2026/4497206
- [T4] Channels as a collaboration hub (M365 Community Conference 2026 deck): https://adoption.microsoft.com/files/microsoft-365-community-conference/2026/pdf/MS14%20-%20Evolving%20channels%20to%20be%20the%20hub%20for%20collaboration%20in%20M365.pdf · Loop in channels: https://support.microsoft.com/en-US/Loop/loop-workspaces-in-teams-channels
- [T5] External collaboration (guests vs shared channels): https://learn.microsoft.com/ko-kr/microsoft-365/solutions/plan-external-collaboration
- [T6] Copilot Chat with and without a licence: https://support.microsoft.com/en-us/topic/get-started-with-microsoft-copilot-61033adf-484d-45f5-a8c3-b89876963bd8 · https://www.microsoft.com/microsoft-365/blog/2025/01/15/copilot-for-all-introducing-microsoft-365-copilot-chat/
- [T7] SMB plan comparison (Teams retention 30-day minimum): https://cdn-dynmedia-1.microsoft.com/is/content/microsoftcorp/microsoft/final/en-us/microsoft-brand/documents/modern-work-plan-comparison---smb-2-2024-08-01.pdf
- [T8] Purview licensing guidance (DLP for Teams chat at E5 level, Business Premium retention/eDiscovery): https://www.microsoft.com/licensing/guidance/Microsoft-Purview
- [T9] CarPlay + Siri messaging: https://mc.merill.net/message/MC979827 · No official Apple Watch app: https://learn.microsoft.com/en-us/answers/questions/4441018/is-there-an-official-microsoft-teams-app-available
- [T10] India prices: https://www.microsoft.com/en-in/microsoft-365/business/with-teams-plans-and-pricing · https://www.microsoft.com/en-in/microsoft-teams/compare-microsoft-teams-business-options (Essentials ₹115 is from a secondary source, unverified)

**Slack**
- [S1] Feature drop, Jan 2026 (Slackbot as an agent): https://slack.com/blog/news/feature-drop-jan26
- [S2] Feature drop, Apr 2026 (Slackbot actions, MCP client, Activity tab, agent dev kit): https://slack.com/blog/news/slack-feature-drop-april2026
- [S3] Security (DLP, EKM, legal hold, eDiscovery, data residency): https://slack.com/intl/en-in/trust/security · Retention: https://trailhead.salesforce.com/content/learn/modules/data-protection-with-slack/manage-data-retention
- [S4] Pricing (India page, USD): https://www.salesforce.com/in/slack/pricing/
- [S5] June 2025 pricing and AI packaging: https://slack.com/blog/news/june-2025-pricing-and-packaging-announcement · https://slack.com/help/articles/39264531104275
- [S6] Plans and features (Lists paid, canvases limited on Free): https://slack.com/help/articles/115003205446 · https://slack.com/help/articles/27204752526611 · https://slack.com/blog/news/introducing-slack-lists
- [S7] iPhone widgets: https://techradar.com/pro/slack-finally-introduces-iphone-widgets-so-theres-no-escape-from-your-notifications-anymore
- [S8] Apple Watch app dropped: https://www.macrumors.com/2018/01/31/slack-removes-standalone-apple-watch-app/

**Zoho Cliq**
- [C1] What's new / AI defaults / MCP: https://zstatic.zohostatic.com/cliq/whats-new.html · https://help.zoho.com/portal/id/community/topic/update-on-default-settings-for-ai-features-in-cliq?page=1
- [C2] Cliq 7.0 (AI agents, MCP, model choice, sheets): https://www.zoho.com/blog/cliq/ai-that-moves-work-forward-zoho-cliq-7.html · https://www.zoho.com/cliq/uninterrupted-work-with-cliq-7.html
- [C3] eDiscovery and retention: https://help.zoho.com/portal/en/kb/zoho-cliq/admin-guides/data-administration/articles/ediscovery-and-data-retention-policies-in-zoho-cliq
- [C4] Data loss prevention (Enterprise plan): https://help.zoho.com/portal/en/kb/zoho-cliq/admin-guides/manage-organization/articles/data-loss-prevention-in-zoho-cliq
- [C5] Integrations: https://www.zoho.com/cliq/integrations.html
- [C6] iOS widgets and Shortcuts: https://help.zoho.com/portal/en/kb/zoho-cliq/user-guides/mobile/articles/widgets-and-shortcuts-with-zoho-cliq · App Store listing: https://apps.apple.com/us/app/-/id1056478397 · Cliq Mini (read receipts, translation settings): https://www.zoho.com/blog/cliq/meet-the-new-cliq-mini.html
- [C7] Older release notes (Hindi added 2020, remote-work check-in): https://help.zoho.com/portal/ja/community/topic/whats-new-in-zoho-cliq-our-2020-updates
- [C8] Pricing: https://www.zoho.com/cliq/pricing.html (INR figures from partner https://precisiontech.in/software/zoho/zoho-cliq/zoho-cliq-in-sriperumbudur/, unverified)

**Connect evidence (in the repo):** docs/COMPARE_SLACK_CLIQ.md, docs/DECISIONS.md (R2-1…R2-11, D07, D09), docs/NEEDS_AMIT.md, docs/NEXT_TASK.md, `apps/web/src/app/(app)/settings/integrations/page.tsx` (the "Coming soon" list), `apps/web/src/components/chat/composer.tsx` (only `/task`), `apps/web/src/app/api/mcp`, `apps/desktop/src/accounts.ts`, `apps/mobile/src/lib/outbox.ts`, `apps/mobile/src/app/help.tsx`.
