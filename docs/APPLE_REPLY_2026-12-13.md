# Apple's "Information Needed" message (Guideline 2.1), received 2026-12-13 — and again 2026-12-18

> **2026-12-18: Apple sent the same 7 questions again**, now also pointing at Guideline 3.2 (apps meant for one company
> must use another distribution). Answer 2 below now says plainly that JD Connect is a public product anyone can sign up
> for. Use **build 11** (see `IOS_GUIDELINE_AUDIT_2026-12-21.md`) (`builds/Connect-1.1.0-10.ipa`: build 9 + the 2026-12-16 push-loop fix). Steps: upload build 10 → build 10 on the version page → recording on build 10 → reply below with the video → same text in
> App Review Information → Notes → submit.
>
> **Done 2026-12-18:** build 10 uploaded (processed, in TestFlight) and attached to version 1.1.0 instead of build 6;
> the reply text is in App Review Information → Notes (password line points to Sign-In Information). Left for Amit:
> the recording on build 10 → reply to Apple's message with the video (and/or Attachment field) → Resubmit to App Review.
> **2026-12-19:** Amit chose to submit without the recording. Item 1 in the Notes field now reads: "Not attached to this submission. Build 10 is ready, and every feature listed below can be tried directly with the demo login in item 3. If you still need a recording, please tell us and we will send one." Resubmit stays disabled until the reply to Apple's message is sent.

> **Use build 9, not 8** (`builds/Connect-1.1.0-9.ipa`, 2026-12-14). Wherever this file says build 8, read build 9.
> Amit's trial of build 8 found blank screens, endless loading and people shown offline while online. Causes and fixes:
> - After the phone slept or changed network, iPhone kept using the dead connection (nearly 4 minutes in the test).
>   New native piece `apps/mobile/modules/connect-net` + `src/lib/transport.ts`: a new connection on return to the app,
>   on a network change, and when an answer is 3 s late (now about 1 s).
> - An answer cut off half-way never timed out, and every reload joined the stuck request (`src/lib/use-api.ts`).
> - The launch screen waited for the server; now it opens from the saved sign-in (`src/app/_layout.tsx`).
> - Chats and threads showed nothing while loading, other placeholders were nearly invisible; errors retry by themselves.
> - Online dots: "not known yet" was drawn as offline; the live connection is now checked every 20 s and on return.
> - Server: the same message sent twice at the same instant was stored twice (`packages/db/src/chat/core.ts`).
> Checked in the simulator only (all screens with dying connections, 60-step stress run: no crash). Needs a real-phone trial.
> Android still uses the JavaScript-only version of this (two connections); not tested there.


Apple did not report a bug. It wants 7 answers and a screen recording made on a real iPhone.

> **DON'T SEND YET.** Website live 2026-12-13 (3f49cfa). Build 7 was on TestFlight 2026-12-14; Amit saw a "Couldn't mark
> read" popup and crashes. **Build 8** (`builds/Connect-1.1.0-8.ipa`, 2026-12-14) replaces it:
> - Popup: fixed. Marking as read shows at once and retries quietly (`apps/mobile/src/lib/read-queue.ts`); loading retries once.
> - Crash: cause NOT confirmed (no crash report yet; not reproduced in the simulator). Libraries updated to versions with
>   iPhone crash fixes (React Native 0.88.2, Expo 58.1.3). Needs a real-phone trial. To read a report from build 8 use
>   `builds/Connect-1.1.0-8-dSYMs`.

## 1. The two fixes (website live 2026-12-13; phone from build 7 on)

| # | What was wrong | What it does now |
|---|---|---|
| 1 | The only owner of a company couldn't delete their account (this included the reviewer login). Someone who signed up but had no company had no delete button on the phone. | Everyone can delete. The app says first what happens to the company: **alone in it** → it closes, and is deleted after 30 days; **others there** → the longest-serving admin becomes owner, otherwise the longest-serving member (never a guest or client). With no company yet: "Delete my account" on Get started, deleted at once. The platform owner's account (Amit) can't be deleted this way. |
| 2 | No way to block a person. | **Block / Unblock** on a profile and in the message menu (phone + website). No direct messages either way, the direct chat leaves your list, and their messages show as "Message from someone you blocked" (tap it to open the profile and unblock). No notifications, unread counts or search results from them. They aren't told. Tasks and leads still work. |

**Next, in order:** Amit uploads `builds/Connect-1.1.0-10.ipa` with Transporter → installs it from TestFlight →
recording → choose build 10 on the version page → reply. The recording must show build 10.

**Android (Google Play build 6):** don't send this code to it over the air. Build 8 uses newer native libraries than
Android build 6 has, so it could crash. Android needs its own new build (after Google answers).

**Building:** React Native's download server can be very slow from here. Before `sh scripts/ios-store.sh` run
`export ENTERPRISE_REPOSITORY=https://maven-central.storage-download.googleapis.com/maven2` (about 5 minutes in all).

## 2. The recording (Amit, on the iPhone, about 4 minutes)

Before you start:
- Update the iPhone to the newest iOS. Install build 10 from TestFlight.
- Turn on Do Not Disturb, so no private notification appears in the video.
- Sign out of JD Connect. **Never open the JD Fusion company in the video** (real customers and staff).
- Have a new work email ready that has never used JD Connect. Not Gmail (refused), not @jdfusion.in (it would join JD Fusion).
- Control Centre → Screen Recording. Start it on the home screen.

Record in one go:
1. Tap the JD Connect icon (the video must begin with opening the app).
2. **Register:** enter the new email → email me a code → type the code → Create an organisation → name it "Demo Traders" → finish.
3. **Delete account:** You → Delete my account → it says Demo Traders closes too → confirm. The app returns to the sign-in screen.
4. **Log in:** store.review@testorithm.com and its password (the dots hide it).
5. Home, then Chats → #general: send a message, add a reaction, open the thread.
6. **Report:** hold a message from Ana Costa → Report message → Spam.
7. **Block:** hold Ana's message → Block Ana Costa → Block. Show the line "Message from someone you blocked". Tap it → Unblock Ana Costa → go back and show her message again.
8. Tasks: open one, tick a checklist item, add a new task.
9. Leads: open Jordan Miles, change the status. Don't call.
10. You: show notifications and appearance. Stop recording.

Watch it once before sending. Delete nothing with the reviewer login, or Apple can't sign in.

## 3. The reply (paste in App Store Connect, and also in App Review Information → Notes)

Attach the video to the reply. Replace `<PASSWORD>` yourself; don't save it in this file.

```text
Hello,

Thank you for reviewing JD Connect. Here is the information you asked for.

1. SCREEN RECORDING
Attached. Recorded on a physical iPhone 17 Pro with the latest iOS. It starts with launching the app and shows registration, account deletion, login, chat, reporting and blocking, tasks and leads. The app has no paid content.

2. PURPOSE AND AUDIENCE
JD Connect is a work app for small and medium businesses. Many teams keep chat, to-do lists and customer enquiries in separate tools, so messages are missed and customers wait. JD Connect puts them in one place:
- Chat: channels, direct messages, threads, photos and files
- Tasks: projects, due dates and reminders
- Leads: enquiries from a company's own website, with a reply timer
It is for business owners, managers and their staff in any company. It is a public product, not an internal app for one business: anyone with a work email can download it, register in the app and create their own organisation, free of charge. Each organisation's data is kept separate. JD Fusion, the developer's own company, was simply the first business to use it.

3. HOW TO ACCESS THE APP
Demo login (tap sign in with email and password):
Email: store.review@testorithm.com
Password: <PASSWORD>
This account is the owner of the demo organisation "App Review", with sample people, chats, tasks and leads. No sample files are needed.
- Chat: Chats tab > #general
- Tasks: Tasks tab
- Leads: Leads tab. Leads is optional per organisation and on in the demo; a new organisation switches it on in Settings > General on the website.
- Report: hold a message > Report message, or open a person's profile > Report. The organisation's owners and admins are notified and our support team gets an email.
- Block: hold a message > Block, or open a person's profile > Block. Their messages are hidden and neither person can send the other a direct message. Unblock on the profile.
- Register: enter a work email and choose an email code, then create an organisation. Free email addresses such as Gmail are not accepted.
- Delete account: You tab > Delete my account. This signs the user out everywhere at once. Personal data is removed by the organisation's admin, or automatically after 30 days. If the user is the only person in an organisation, it is closed and deleted too. If you delete the demo account, please tell us and we will create it again.
- Content safety: on the sign-in screen users accept the Terms of Service (zero tolerance for objectionable content and abusive users). Offensive words are hidden automatically (a swear word shows as s***). Reports reach the organisation's admins and our support team; we act within 24 hours.
Roles (owner, admin, manager, member, guest) use the same app. The owner login above sees every feature.

4. EXTERNAL SERVICES
- Our own private server: accounts, messages, files, tasks and leads. Sign-in is our own system (email with password, or email code).
- Gmail SMTP (Google): sends sign-in codes and email notifications
- Expo push service and Apple Push Notification service: notifications
- Expo EAS Update: app updates (JavaScript only)
- Phone calls to a customer open the iPhone's Phone app, or RingCentral if the user has it installed.
The app uses no payment processor, AI service, advertising or tracking.

5. REGIONAL DIFFERENCES
The app works the same in every region where it is available. It is in English and Hindi, and times follow the user's time zone. It is not offered in mainland China.

6. REGULATED INDUSTRY / PROTECTED MATERIAL
Not applicable. JD Connect is a general business communication tool. It is not in a regulated industry and includes no protected third-party material.

7. IN-APP PURCHASE
None. The app is free, has no In-App Purchase and no paid content, and all its features are available without payment.

Kind regards,
Amit Srivastav
JD Fusion
support@jdfusion.in
```

## 4. How the answers were checked (2026-12-13)

- Services: names of the production keys on GitHub. No key exists for AI (Anthropic), GIFs (Giphy), payments (Razorpay),
  Google or Microsoft sign-in, so those are off. **If one is switched on, update answers 4 and 7 first.**
- Login, demo content, report: read in the code. Deletion and blocking: tried in the iPhone simulator and the website on a local copy. The reviewer login was not tried (only Amit has the password).
