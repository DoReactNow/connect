# Two people at once + the full lead journey (2026-12-09)

Third QA pass, after `docs/QA_MOBILE_2026-12-08.md` (screen by screen) and `docs/QA_MOBILE_FEATURES_2026-12-09.md`
(feature by feature). This time I watched **both ends at the same time**:

- **Karan** (sales agent) on the iPhone 17 Pro simulator
- **Priya** (admin) on the website

Then I sent **test leads through the real website lead API**, signed exactly the way the three sites sign them. I
followed each lead from arrival to round-robin assignment, Karan's update on the phone, Priya's dashboard, a missed
reply limit with reassignment, and the site later reporting a reply and a "won".

Everything ran on a local test copy with demo data:

- No emails or phone pushes were sent.
- Sync back to the real sites was off.
- For the test, the junkyardgold source was set to round-robin (Karan + Ananya) with a 2-minute reply limit.

Nothing was fixed or published.

Severity: **High** = broken or blocks work, **Medium** = confusing or slows people down, **Low** = polish.

---

## Fixed on 2026-12-09 (local, not yet published)

| Finding | Fix | Checked |
|---|---|---|
| Phone blank after sign-out / fresh install | 10 missing screens added to the signed-in group; new test `apps/mobile/test/route-guards.test.mjs` fails if a screen is ever left out | Sign-in page shows; test fails without the fix |
| Phone sign-in has no Google / Microsoft / sign-up | "Continue with Google / Microsoft" appear when the server has those keys (same rule as the website); "New to Connect?" hint under the email-code option | Hint seen; Google / Microsoft not tried (no keys locally) |
| L1 + L5 note doesn't stop timer; I called / I texted hidden | Big "I called / I texted" buttons under the timer while it runs; saving only a note asks "Did you reach the customer?" (I called / I texted / just the note); "✓ Saved" shown and keyboard closes | Tested on the iPhone |
| L2 + L3 reassigned lead arrives late, then nobody watches | The next person gets a full reply limit and their limit is watched; each person in the rotation gets one turn, then the lead stays and admins are alerted again; alert times say "12:49 AM IST" | DB test + live (LD-2020 arrived with a fresh 2 min) |
| L4 reply leaves "New" | A site-reported reply moves New → Contacted (Connect's own I called already did) | DB test |
| L6 working an unassigned lead doesn't claim it | Changing status or logging a call on an unassigned lead assigns it to you | Typecheck; not tried live |
| L7 one save = three history rows | The automatic "Replied" row is hidden when the same person changed the status at the same moment (phone + website) | Phone history checked |
| L8 times without a zone | Lead header and history name the zone when it isn't the phone's clock ("1:14 PM CST"); Home greeting and date follow the phone's clock | Phone checked |
| L9 "Overdue 349h 5m" | Now "Overdue 14d 13h" | Website checked |
| L10 no Leads tab badge | Leads tab shows the "New for you" count, live, and drops when you open a lead | Phone checked |
| L11 settings overlap / no "Saved" | Webhook URL and secret stacked; switches, choices and rotation tick boxes show a short "Saved" | Website checked |
| L12 note box behind keyboard | The page scrolls the note box above the keyboard; dragging closes the keyboard | Phone checked |
| Chat: "· edited" on deleted messages | Hidden; wording now "This message was deleted." on both | Phone checked |
| Chat: red "New messages" while looking | Only messages that were unread when you opened the chat get the line (phone + website) | Phone checked |
| Chat: grey counts on unmuted channels | Purple unless muted; muted chats now show a grey count (like the website) | Phone checked |
| Website message menu cut off | Menu limited to the room available and scrolls inside | Not checked on a short window |

Still open from the earlier lists (not part of this pass): the ↳ circle behind avatars, the iPhone first-tap issue,
the chat-list delay of a few seconds.

## 1. CRITICAL — the phone can't get back to the sign-in page

**[Both phones]** After **Sign out**, or on a **fresh install**, the app shows a **blank screen** instead of the
sign-in page. Closing and reopening doesn't help. Tapping the blank area opened the GIFs screen. **Anyone who signs out,
or installs the app on a new phone, may be unable to sign in.**

- **Cause:** 10 screens added on 25 Nov aren't listed inside the "signed-in only" group in
  `apps/mobile/src/app/_layout.tsx`:
  - bookmarks
  - edit-history
  - edit-profile
  - gifs
  - image-viewer
  - new-poll
  - out-of-office
  - person
  - schedule-time
  - scheduled

  When nobody is signed in, the app lands on one of them (empty) instead of sign-in.
- **Confirmed:** adding those 10 lines inside that group (a local test change, not published) makes the sign-in page
  appear straight away.
- **Until it's fixed: don't sign out on your real phone.**

Also on the phone sign-in page:

- No Google or Microsoft buttons.
- No "Get started / sign up" path. The website has all of these. — Medium

---

## 2. Chat between two people — what the other person sees

Test: Priya (website) and Karan (iPhone) in a direct message.

| Action | Other screen | Result |
|---|---|---|
| Priya sends a DM while Karan is on his Chats list | DM jumps to the top with a purple **1** and the Chats tab badge goes up | ✅ Works. Took **1–6 s** to appear (not instant) |
| Karan opens the DM | Priya's "Sent" changes to **Read** | ✅ Works |
| Karan types | Priya sees "**Karan is typing…**" | ✅ Works |
| Karan sends | Appears on Priya's screen | ✅ Works, under **0.5 s** |
| Priya reacts 👍 | Reaction appears on Karan's phone | ✅ Works |
| Priya edits her message | New text plus "· edited" on the phone | ✅ Works |
| Priya deletes her message | Becomes "Message deleted" on the phone | ✅ Works |

Problems found:

- **[Phone]** A deleted message still shows the "· edited" link. Tapping it opens an error page: "Couldn't load the
  edit history — Message not found". The old text is *not* leaked. — Medium
- **[Both]** A red "**New messages**" line appears even while you're looking at the chat when the message arrives, and
  it stays. Seen on the website too. — Medium
- **[Phone]** Unread counts on **sales** and **parts-sourcing-demo** are **grey**, but Karan hasn't muted them. Grey
  should mean muted. — Medium
- **[Phone]** Karan's Home says "**Tue, 8 Dec**" at 12:27 AM on 9 Dec (India). Lead pages show US times without a label
  ("1:00 PM"), while Chats show India time ("12:27 AM").
  - Cause: Home and lead pages follow the *profile* time zone (Karan's is US Central), but chat times follow the
    phone's clock.
  - For night-shift staff working US leads this is confusing. Every time should say which zone it is in, or all should
    follow one rule. — Medium
- **[Both]** Wording differs: the website says "This message was deleted.", the phone says "Message deleted". — Low
- **[Website]** On a short window, the "…" menu on a message opens upward and its top is cut off: the emoji row, Reply
  and Forward are hidden. — Low
- Still seen from the earlier lists:
  - the ↳ reply-arrow circle behind every avatar on the phone
  - the first tap after a screen change being ignored on the iPhone

Not covered in this pass: threads, @mentions, forwarding and pinning between the two screens (covered one-sided in the
feature list), and real phone notifications (pushes are off in the local copy).

---

## 3. The lead journey — from the website form to "won"

### What happened, step by step

1. **12:29:34** — Test lead **LD-2018** (Megan Turner, TX) arrives through the signed webhook.
   - **Round-robin gives it to Ananya.**
   - Alerts go out right away: "New lead" to Priya and Amit, "Lead assigned to you — reply by 12:31 am" to Ananya.
   - Priya's Leads inbox shows it at the top with "2 min left".
2. **12:30:00** — Test lead **LD-2019** (Derek Lawson, AZ) arrives. **Round-robin gives it to Karan** (alternating
   correctly).
   - It appeared **live** on Karan's open Leads list with a red "**Reply in 1:56**" countdown.
   - "New for you" went from 1 to 2.
3. **Karan opens LD-2019.** The page shows a ticking "1:49 left".
4. **Karan types "Called Derek, wants price…" and taps Save update.**
   - ⚠️ The note was saved, but the lead **stayed "New" and the clock kept running**.
   - The "Contacted" chip I tapped didn't register (the iPhone's first-tap problem).
   - Nothing told Karan that his note does *not* count as contacting the customer. See finding L1.
5. **Karan uses "…" → "I called"** (it says "Stops the reply timer").
   - Pop-up: "Logged — timer stopped".
   - The page shows "**Replied in 1m · Contacted**".
   - **Priya's dashboard updated live** to Contacted / Replied in 1m. ✅
6. **12:31:37** — LD-2018 passes its limit with no reply from Ananya (5 s after the deadline).
   - It **moves to Karan**.
   - "Past reply limit" alerts go to Priya, Amit and Ananya. ✅
   - ⚠️ Karan's alert says "**reply by 12:31 am**", a time that had already passed. The lead lands in his list already
     "**1 min late**" in red. See finding L2.
7. Nothing more happens to LD-2018 for the next 2+ minutes.
   - It isn't moved again.
   - No one is told that Karan has also missed it. See finding L3.
8. **The site reports a staff SMS reply** (`lead.replied`) on LD-2018.
   - The timer stops live on Karan's phone ("Replied in 5m").
   - The status **stays "New"**. See finding L4.
9. **The site marks LD-2019 as Won** (`lead.updated`).
   - Shows "Won" on Priya's dashboard right away.
   - The lead drops out of Karan's open list. ✅
   - Karan gets no message that his lead was won. — Low

### Findings

| # | Finding | Where | Severity |
|---|---|---|---|
| L1 | **Saving a note that says "called" doesn't stop the reply timer or change the status.** Only "…" → I called / I texted, or picking a status chip, does. Nothing on screen says so, and the Save button just goes pale with no "Saved". A salesperson will believe they've handled the lead while the clock runs out and the lead is taken away. | Lead page [Phone] | **High** |
| L2 | **A reassigned lead gives the next person no time.** The reply deadline isn't reset when the lead moves, so the new person receives it already late and the alert says "reply by" a time in the past. | Reply limit / reassign | **High** |
| L3 | After the reassignment, the new person's miss isn't tracked: no second alert, no further move, the lead just sits there "late". | Reply limit | Medium |
| L4 | When the site reports a reply (`lead.replied`) or a person logs a call, the timer stops, but the status can stay "New" (LD-2018: "Replied in 5m · New"). New + Replied together is confusing in lists and reports. | Leads [Both] | Medium |
| L5 | The phone's "I called / I texted" are hidden in the "…" menu. The big visible buttons are "Call" (opens the dialer) and "Save update" (doesn't stop the timer). The website shows "I called them / I texted them" as buttons on the page. | Lead page [Phone] | Medium |
| L6 | Acting on an unassigned lead (e.g. setting it to Contacted) doesn't make you its owner. Emily Ward stayed "Unassigned" after Priya updated her. | Leads [Both] | Medium |
| L7 | One "Save update" (status + note) creates three history rows at the same second (Status changed / Replied / Note). | Lead history | Low |
| L8 | Times: the lead header shows "1:00 PM" with no zone (Karan's profile zone), while Location shows "12:00 PM MST" and Chats show India time. Alerts write "12:31 am IST" in lowercase while the app writes "12:31 AM". | Leads [Phone] | Medium |
| L9 | The website shows very late leads as "**Overdue 349h 5m**"; the phone shows "14d late". | Leads inbox [Website] | Low |
| L10 | The Leads tab on the phone has no badge when a new lead is assigned to you. Only the "New for you" chip inside the tab changes. Without a push (e.g. notifications off) a new lead is easy to miss. | Tab bar [Phone] | Medium |
| L11 | Settings → Lead sources at ~1000 px wide: the "Form webhook URL" and "Secret" labels overlap. Ticking people or switching to Round-robin saves silently, with no "Saved". | Website settings | Low |
| L12 | On a lead page with the keyboard open, Back does nothing and Return adds a new line. You have to tap the page first. The "What did the customer say?" box is hidden behind the keyboard. | Lead page [iOS] | Medium |

### What worked well

- **Signed webhook intake:**
  - a correct signature is accepted
  - lead numbers continue in order (LD-2018, LD-2019)
  - the site's own ref (JG-QA1001) is kept
- **Round-robin:** alternates Ananya → Karan correctly, and the history says "Auto-assigned · round-robin among people
  on shift".
- **Live updates:** new leads and status changes appear on the phone and the website within a second or two, with no
  refresh.
- **Countdown:** ticks on both the phone and the website. "I called" stops it and shows "Replied in 1m".
- **Missed limit:** handled within 5 s. Admin alerts reached the right people (Priya as the chosen alert person, Amit as
  owner, plus Ananya).
- **Site events:** `lead.replied` and `lead.updated` (won) were applied and shown live on both ends. The site's
  "assignedTo: Ravi" was ignored, as designed (Connect wins).

---

## Suggested fix order

1. Sign-in guard on the phone (section 1) — blocks anyone who signs out or installs fresh.
2. L1: make "Save update" with a note count as contact, or clearly ask "Did you reach the customer?". Put "I called /
   I texted" on the page as on the website (L5).
3. L2 + L3: give the next person a fresh reply limit when a lead moves, and keep watching it.
4. L4: replying should move a "New" lead to "Contacted".
5. One clear time-zone rule with labels (chat, Home, leads, alerts).
6. Chat polish: grey counts on unmuted channels; the "New messages" line while viewing; "· edited" on deleted
   messages.
