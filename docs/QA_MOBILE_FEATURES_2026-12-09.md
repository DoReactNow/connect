# Phone app QA — using every feature as a staff member (2026-12-09)

Second pass after the screen-by-screen review (`docs/QA_MOBILE_2026-12-08.md`). This time I used the app the way staff do:
sending, replying, reacting, editing, deleting, threads, forwarding, search, mentions, pinning, tasks, leads. A second
person (Ravi, on the website) sent live messages at the same time. Chat actions were **screen-recorded and checked frame
by frame** to catch jitter.

Devices: iPhone 17 Pro simulator (iOS 26.5) and Pixel emulator (Android 15), local test copy with demo data. Nothing was
fixed or changed.

Severity: **High** = broken or very annoying in daily use, **Medium** = confusing or slow, **Low** = polish.
Tags: **[Both]**, **[iOS]**, **[Android]**.

---

## The jitter you saw in chat and replies — what causes it

1. **[iOS] The chat doesn't move up when the keyboard opens.** The newest messages, the message you're replying to, and
   your own just-sent message are all hidden behind the keyboard. — High
2. **[iOS] After Send, the list jumps abruptly** from wherever you were to the bottom, in one frame, with no smooth scroll.
   That's the "jump" people feel on every send and reply. — High
3. **[Both] Actions wait for the server before anything moves** (~1–1.5 s): Send shows a spinner before the message
   appears, and after picking a reaction or confirming Delete nothing happens for over a second. Then everything changes
   at once. — High
4. **[iOS] The first tap after any pop-up, menu, keyboard or screen change is ignored.** Long-press with the keyboard open
   only closes the keyboard; Back, tabs, rows, the message box need a second tap. This makes the app feel laggy and
   "jittery" everywhere. — High
5. **[Both] A reply-arrow circle (↳) is stuck behind every avatar.** Cause found: the swipe-to-reply arrow is drawn
   underneath each message, and the message row is see-through, so it shows all the time
   (`apps/mobile/src/components/chat/message.tsx`, around line 298). — High
6. **[Both] Small layout jumps:** a reaction appearing pushes the last message under the message box; the "Read" tick
   blinks off and on as you send; on opening a chat the bubbles appear too wide for a frame then snap narrower; deleted
   messages flash back for a moment before becoming "Message deleted". — Medium

---

## Feature by feature

### Opening a chat
- [iOS] ~0.7 s from tap to chat; first frame shows bubbles too wide (text off the edge), then they snap. — Medium
- [iOS] While opening, the filter chips on Chats flash overlapping text for a frame. — Low

### Typing and sending
- [iOS] Keyboard hides the newest messages (list doesn't scroll). — High
- [iOS] After Send the new message is hidden behind the keyboard; you must scroll to see it. — High
- [Both] ~1 s spinner on the Send button before the message shows (not instant like WhatsApp). — High
- [iOS] Empty gap between the message box and the keyboard. — Low
- [iOS] Dragging the chat doesn't close the keyboard. — Medium
- [Android] Keyboard handling is fine: the chat moves up and the new message is visible. — (works)

### Receiving a live message
- [Both] Arrives within a second and scrolls into view. — (works)
- [Both] A red "New messages" line appears even though you're looking at the chat, and stays. — Medium

### Reply (quote)
- [iOS] With the keyboard open, long-press only closes the keyboard; you must long-press again. — High
- [Both] After choosing Reply, the keyboard doesn't open; on iOS the first tap on the message box is ignored too. — Medium
- [iOS] The message you're replying to is hidden behind the keyboard while you type. — High
- [iOS] On send the list jumps abruptly to the bottom. — High
- [Both] The quoted message inside the reply is cut to a few words ("Live message from Ra…") because the bubble is only as
  wide as the reply. Quoted text is small and pale on purple. — Medium
- [Both] Tapping the quote doesn't jump to the original message (not built). — Medium
- [Android] The "Replying to…" bar covers the last message in the chat. — Medium
- [Both] Replying to your own message says "Replying to Priya Sharma" (could say "yourself"). — Low

### Swipe to reply
- [Android] Works (swipe a message right). Your own bubble slides off the right edge and is clipped; the ↳ arrow never
  moves because it's the stuck background icon. — Medium

### Threads
- [Both] "Reply in thread" shows a blank screen for ~2 s with no spinner. — Medium
- [Both] Keyboard doesn't open automatically. — Low
- [Both] "Also send to #sales" row is too short; its text touches the line below. — Low
- [iOS] On the first send the bottom bar flickers (message box drawn twice for a frame). — Low
- [Both] Sending is quick; you're auto-set to "Following"; "2 replies" shows under the message. — (works)

### Reactions
- [Both] ~1.5 s with no feedback after tapping an emoji; then the menu dissolves with the chat and menu overlapping. — High
- [Both] The new reaction row pushes the last message under the message box. — Medium

### Edit
- [Both] Works and opens the keyboard. — (works)
- [Both] "Edit" is near the bottom of a long menu; the message being edited is hidden and not highlighted. — Medium
- [Both] Once a message has been edited, its menu has 14 items and no longer fits: "Edit" is cut off and "Delete" is
  off-screen until you scroll the menu, which also scrolls the emoji row away. — High
- [Both] "· edited" underline starts under the dot and space. — Low

### Delete
- [Both] After "Delete" the dialog stays ~1.5 s with no feedback; the message flashes back, then becomes "Message
  deleted"; the list nudges twice. — Medium

### Forward
- [Both] Works. The picker doesn't show which message you're forwarding. — Low
- [Both] Success is a blocking "Forwarded / OK" pop-up (a short toast would do). — Low
- [Both] The same group shows an "RK" avatar here and a people icon in the Chats list. — Low

### Mark as unread
- [Both] Works but also throws you out of the chat to the Chats list. — Medium
- [Both] The unread count shows **grey** on a channel that isn't muted (grey should mean muted). — Medium

### @mentions
- [Both] **No suggestion list while typing @.** A mention only works if you type the full name exactly ("@Ravi Kumar")
  or use + → Mention. "@ravi" goes out as plain text and Ravi isn't notified. — High

### Drafts
- [Both] Clearing a draft isn't saved: text I typed and then deleted on the iPhone ("Hi @rav") came back on Android. — Medium

### Search (Chats)
- [Both] Finds chat names and message text. — (works)
- [Both] Opening a found message opens the chat at the bottom; it doesn't scroll to or highlight the message. — Medium
- [iOS] After using the search box the keyboard can't be closed by scrolling or tapping elsewhere (only the keyboard's
  Search key), and it covers the bottom tabs. — High
- [iOS] Coming back from a chat, the old search text is still there and the keyboard pops up again. — Medium

### Chats list
- [Both] Long-press only offers "Move to section" and "Pin chat" (no Mute, Mark read/unread, Leave). — Medium
- [Both] Pin chat works; Pinned / Chats headings appear. — (works)
- [Both] Newest-first order with unread on top works. — (works)

### Tasks
- [Both] **Swiping a task right (complete) shows an orange "Snooze" bar with a clock icon**, yet it actually marks the task
  done. Staff will think they snoozed it. — High
- [Both] After the swipe, the row snaps back, a refresh spinner appears, the list jumps, then the task vanishes; no Undo. — Medium

### Leads
- [iOS] The "What did the customer say?" box is hidden behind the keyboard while typing. — High
- [Both] After "Save update" the keyboard stays open; no "Saved" confirmation. — Low
- [Both] Status update works (Contacted + green "Replied"). — (works)
- [Both] Header time vs History "Lead received" time still differ with no labels (e.g. 6:49 AM vs 8:09 AM). — Medium

---

## Correction to the 2026-12-08 list
The earlier list said the iPhone tab bar shows no unread badges. That was wrong: the badge appears on Chats when there is
something unread; there was nothing unread during the first pass.

## Not covered
Sign-in / sign-up, real push notifications (simulators can't receive them), camera/photo/file upload, voice notes, polls
being voted on, Android keyboard typing in depth (emulator keyboard is unreliable).
