# iPhone app vs Apple's App Review Guidelines — audit 2026-12-21

Checked against Apple's guidelines page ("Last Updated: October 16, 2026"), the phone app code (build 10),
the website pages it links to, and the App Store Connect listing (read through Apple's API).

## Why the two rejections happened

Both were **"2.1 Information Needed"**, not a broken rule. Apple wants a **screen recording made on a real iPhone**
plus 7 written answers. The written answers are now in the Notes field; the recording has never been sent.
**Without the recording, a third request is very likely.** (Apple also adds a "Prevent Common Issues" list to every
such message; it is a reminder, not a finding.)

The audit below found other problems Apple would most likely raise once it starts the real review.

## Must fix before submitting

| # | Rule | Problem | Fix | Who |
|---|------|---------|-----|-----|
| 1 | 1.2 User content | Apple requires "a method for filtering objectionable material from being posted". The app has report and block, but **no filter**. | Server checks every message, poll, file name and profile name against a list of abusive words and refuses or masks them. Same on website, desktop and phone. | Claude |
| 2 | 1.2 User content | People who register in the phone app **never agree to the Terms**. Apple's standard 1.2 rejection asks for terms that users accept, saying there is no tolerance for objectionable content or abusive users. The website shows the line; the phone app doesn't. | "By continuing you agree to the Terms and Privacy Policy" on the phone sign-in / register screen, and Terms in You → Help. | Claude |
| 3 | 1.2 User content | The Terms say "abusive" content isn't allowed but not **what we do about it**, nor how fast. Apple expects "timely responses" to reports (its usual wording: within 24 hours). | Add to the Terms: zero tolerance; reported content is reviewed and removed, and the person removed, within 24 hours. | Claude writes, Amit approves |
| 4 | 2.3.6 Age rating | The age-rating answers say **User-Generated Content: No**. Chat, photos and files are user content. Wrong answers are a rejection reason. | App Store Connect → App Information → Age Rating → Edit → User-Generated Content: **Yes**. The rating may go up; that's fine. | Amit |
| 5 | 2.1 | Screen recording on a real iPhone (asked twice). | Record on the new build after the fixes, following `APPLE_REPLY_2026-12-13.md` section 2. | Amit |

## Should fix (could be raised)

| # | Rule | Problem | Fix | Who |
|---|------|---------|-----|-----|
| 6 | 2.3.1 / 3.2 | The description and 2 of 7 screenshots show **Leads**, but a company that registers gets Leads **off**, and it can only be switched on in website Settings. A reviewer who registers sees no Leads tab. It also makes the app look built for one company (3.2). | Say it in the description: "Leads (switch on in Settings) …", and in the Notes. Or turn Leads on for every new company. Recommended: the wording change. | Claude writes, Amit pastes |
| 7 | 2.3 | Camera, photos and Face ID permission texts say "Connect", the app is "JD Connect". | Change to "JD Connect" (needs a new build). | Claude |
| 8 | 2.5.19 Hidden features | AI summaries, GIFs, voice messages and Google/Microsoft sign-in are in the code but **switched off** (no server keys). That's fine now. **Don't switch any of them on** without telling Apple in the next version's notes; AI also needs a consent screen (5.1.2). | Leave off. | Amit (remember) |
| 9 | 3.1.1 | The Terms mention features "your organisation pays for", and the website has placeholder paid plans (not active). The phone app shows no prices — good. | Remove the "pays for" wording for now. If paid plans go live, the phone app must not sell or mention them. | Claude |
| 10 | 5.1.1 / 5.1.2 | App Privacy answers in App Store Connect must match what the app collects (name, email, phone, messages, photos, user ID, device ID for push, crash data; no tracking). Not readable through the API. | Open App Privacy and compare with this list. | Amit |
| 11 | 2.3.9 | Screenshots must not show real people's data. | Confirm the 7 screenshots came from the demo company, not JD Fusion. | Amit |

## Checked and fine

- Account deletion in the app (You → Delete my account) — 5.1.1(v)
- Report and Block on messages and profiles — 1.2
- Contact: You → Help → Support page shows support@jdfusion.in — 1.2 / 1.5
- Privacy Policy linked in the app and in the listing; Support and Marketing URLs open — 2.1 / 5.1.1(i)
- Sign-in uses only our own system on iPhone (Google/Microsoft hidden on iOS), so "Sign in with Apple" is not required — 4.8
- No in-app purchase, ads or tracking; encryption flag set — 3.1 / 5.1.2
- Name is exactly 30 characters; categories Business + Productivity; 7 real-app screenshots — 2.3
- Permissions: camera, photos, Face ID only, each with a reason; notifications asked, app works without them — 5.1.1(ii) / 4.5.4
- Demo login in Sign-In Information; Notes answer all 7 questions — 2.1
- Over-the-air updates only fix and polish; no new features are switched on remotely — 2.5.2

## Order

1. Claude: fixes 1, 2, 3, 7, 9 → tests → website deploy → **build 11** (Amit's go-ahead for each publish).
2. Claude: new description text (6) and updated Notes text for Amit to paste.
3. Amit: age rating (4), App Privacy check (10), screenshots check (11).
4. Amit: install build 11 from TestFlight, record (5).
5. Amit: choose build 11, paste texts, reply to Apple with the video, Resubmit.

## Done in code (2026-12-21, not published yet)

- **Filter (1):** `packages/shared/src/moderation.ts`. Offensive English, Hindi and Hinglish words are hidden with stars ("s***") in messages, edits, polls, channel topics and group names, and in task titles, descriptions and comments. Channel names and people's names with such words are refused. Mentions, links and code are never touched. Tests: `packages/db/test/moderation.test.ts`.
- **Terms on the phone (2):** the sign-in screen says "By continuing you agree to the Terms of Service — no offensive content and no abusive behaviour — and the Privacy Policy" with both links; You → Help & feedback has a Terms of Service row.
- **Terms text (3, 9):** zero tolerance + 24-hour review added; "Plans and payment" replaced by "JD Connect is free"; the **"Draft — not checked by a lawyer" banner removed** (Apple rejects draft or placeholder pages, 2.1). Privacy policy now says how to delete your own account.
- **Permission texts (7):** "JD Connect uses …" (in build 11).
- Checked in the iPhone simulator on a local copy: the Terms line and links, the Help row, and a message with a swear word arriving as "s***" (stored that way too). Database tests 102/102, quick tests 59/59, phone tests 57/57, type checks clean.

## Paste into App Store Connect (Amit)

**Version 1.1.0 → Description** (replace all):

```text
JD Connect brings your team's chat, tasks and customer leads together in one app.

CHAT
• Channels, direct messages and group chats
• Threads, reactions, mentions and polls
• Share photos and files
• Search everything, save messages, schedule a message for later

TASKS
• My Tasks, projects and due dates
• Quick add: type "Call Sarah @Ravi tomorrow 10am" and it's done
• Reviews, reminders and swipe to finish, in your own time zone

LEADS (optional, switch on in Settings)
• Connect your website's enquiry form and new enquiries arrive in seconds, with a reply timer
• Call or text the customer, log the call and update the status
• If nobody replies in time, the lead moves to the next person and the admin is told

YOUR WORKSPACE, YOUR RULES
• Create your company in a minute and invite your team with a link
• Roles and permissions, and access only from your office network if you want it
• Face ID lock, two-step sign-in, light and dark mode, English and Hindi

SAFE FOR WORK
• Offensive words are filtered automatically
• Report a message or a person, and block anyone

Free. Sign in with your work email: a password or a one-time code. No ads, no tracking.
```

**App Review Information → Notes:** the reply text in `APPLE_REPLY_2026-12-13.md` section 3, with the password line as
"Password: as in Sign-In Information above" (3,905 characters; the box takes 4,000).
