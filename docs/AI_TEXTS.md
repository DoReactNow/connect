# AI texts (live from 2026-12-30, step 2 of the AI texting plan)

When nobody answers a customer, that website's own AI texts them. **Off by default**, twice: Settings → Leads → AI texts (main switch), and per website in Settings → Lead sources (Off / Test / Everyone). Test texts only the phone numbers listed in Settings → Leads.

**Name (Amit, 2026-12-30):** Mia on all four websites (first Mia, Ava, Claire and Nora; one name since migration 0044). Each website gives her its own way of talking. A customer who was already texting with another name keeps that name (`lead_ai_texts.name`). **She doesn't mention being an AI, but says so when a customer asks (Amit, 2026-12-31).** The first text still says "Mia, the AI assistant" where the law wants that up front: Maine only (10 MRSA 1500-DD; Amit left out New Jersey and California on 2026-12-31 after seeing what their laws say), going by their ZIP or state, or the area code when they gave neither; never for an unknown place, and once per customer (`mustSayAi` in `packages/db/src/leads/customer-hours.ts`; checked 2026-12-31, not legal advice). She sends by herself; no agent approves each text.

**She sells (Amit, 2026-12-30: "It's a sales process and not customer service"):** she compares two or three mileage options, recommends one, asks one question per text, answers doubts about price and trust with facts, and sends the order link when they're ready; an agent then calls to confirm before the card is charged. No made-up urgency, holds or "best price". Parts without a price: she asks the mileage they want and how soon, and an agent gives the price. The wording is in each website's `src/lib/texter.ts`.

**Cost (measured 2026-12-30 on 47 texts per website):** about 0.6 cents a text on JG and JUP, 0.8 on UET and TF, so 3 to 5 cents for a chat of five texts. Sonnet 5.6, low effort; her instructions are cached for an hour. Before that (Opus 5.5, no caching) it was 2 and 4 cents. Haiku 5.5 costs a tenth of a cent but sold clearly worse. Test runs use the same website keys, so they show up in the key totals.

**A dead AI key** (expired, or out of credit): the website answers `AI key …`, the waiting customer goes to a person as with any failure, and owners and admins get "<name> has stopped · <website>", at most every six hours per website.

## Who does what
Connect decides **when**. Each website writes and sends **its own** texts, from its own catalog, prices, rules and text number, and keeps the chat. Connect stores what she sent, not the chat.

**The websites never mix.** A request goes only to the lead's own website, signed with that website's own secret, with only that website's own lead id. As a last check, a text naming another of the org's websites (name or address) is never sent, whether she or an agent wrote it.

## When she texts
- A new quote, price or text lead with no "Call customer" tap within 30 s (setting).
- The agent taps "No answer", or the call timer runs out with no update.
- The customer texts: at once; when a person has already replied, only after 2 minutes without a human answer.

She never texts during a running call timer, a wrong number, an order, won or lost leads, test leads, leads from before she was switched on, or a customer an agent switched her off for. If an agent taps Call or texts while she is writing, her text is dropped. There is no time window: texts go out day and night (Amit, 2026-12-30). Every request or text gets **one** answer, however long it waited for a person; then she is quiet until the customer writes again (an unanswered call hours later doesn't trigger a second text). An assigned agent has the reply limit, 30 minutes at most, to answer first. A call doesn't answer a text: a lead that began as a text, or a later text, is still answered when the agent only called. After 48 hours without an answer (we were down) nothing goes out. When that website's office is closed, its AI is told so and must not offer or promise a call right now. At most 15 texts per lead per day.

**Catch-up (Amit, 2026-12-30: "48 hours works best"):** whoever still waited for an answer from the 48 hours before go-live gets one text, from 9 AM where they are (`lead_sources.ai_backlog_before`, migration 0043). `readBacklog` first reads each chat from the website, which also knows the texts staff typed in the RingCentral app; the deploy log lists who was still waiting.

**While tap to call is off** nobody can tell whether an agent is on the phone. A lead assigned to an agent is then left to them for the reply limit (15 min), counted from the request or the customer's last text; only after that does she step in. A lead with nobody assigned (off shift) gets her text after 30 s.

**Her text is not a reply.** The reply limit keeps running and the number stays hidden, so a person still calls.

**Left checkout (Amit's card, 2026-12-31: "Add a notice"):** the checkout pages of Tagore Fusion and Used Engine Transmission say we may text about the order. Whoever leaves after seeing that gets one text after 45 minutes (`left_checkout`), and more only if they answer. Phone companies allow one text about an order somebody left. Checkouts from before the notice get none: an agent calls.

**Follow-ups (Amit, 2026-12-31: "Mia can try even after multiple attempt till the time the customer simple says stop texting or they have already purchased"):** when a customer goes quiet, also after an agent's text, quote or call, she writes again 1, 3, 7, 14, 21, 31, 45, 59 and 80 days after their last word (`FOLLOW_UP_DAYS` in `ai-texts.ts`).
- Any text or call in between starts the wait again; a text from the customer starts the whole row over. It ends 90 days after their last word, because an inquiry counts as a business relationship for three months (47 CFR 64.1200(f)(5)).
- It stops at once for: STOP in any wording, a wrong number, a clear no, Won or Lost, an order on any of the websites, a sale in JD CRM, or Mia switched off for the lead. What she reads in the chat is kept in `leads.ai_done_at` / `ai_done_why`. A follow-up an agent planned comes first.
- **No opt-out line in her texts** (Amit, 2026-12-31: "they are going to send STOP and will be marked as spamming by RingCentral"; told that RingCentral's content policy asks for opt-out instructions). Not even a softer one: each website takes such lines out of the chat she reads, has her rewrite a text that still has one, and cuts the sentence if it is there again (`src/lib/text-lines.ts`; the same for AI when nobody asked). STOP, "stop" in other words, "found one", "all set" and a plain "no" all end the texts. The automatic confirmation after a request still says "Reply STOP to opt out".
- Listings that say "90,000 miles or less": she keeps "or less", never says the unit is in stock, on hand or already tested, and doesn't explain how the office fills the order (Amit, 2026-12-31). A direct question goes to an agent.
- One website at a time: a customer who asked on several websites hears only from the newest one.
- Only 10 AM to 8 PM where the customer is, with the stricter days of some states. Answers to a customer's own text still go out day and night.
- At most one follow-up per website every 3 minutes, so a backlog goes out slowly. Leads up to 30 days older than the switch-on are included.
- Only customers who agreed to texts or wrote to us. The website checks that and answers `no_texts` otherwise.
- Off switch: Settings → Leads → "Follow up with customers who went quiet" (`lead_settings.ai_follow_ups_since`).
- She can't know about a purchase or a no that nobody recorded: mark the lead Won or Lost.

**Hand-off:** discounts, test reports, photos, orders, returns, complaints, uncertain fit, or a customer asking for a person. The agent is alerted at once; managers after 5 minutes if nobody takes it.

**When it fails:** 3 tries with the same id (the website sends each id once), then the agent is alerted.

## Contract: `POST https://<site>/api/connect/texts`
The address is the sync endpoint with `/sync` replaced by `/texts`. Same signing as sync (`docs/LEAD_SYNC_API.md`). Body `{ event, occurredAt, lead: { id }, … }`, answer `{ ok: true, … }`; anything else is a failure.

| event | extra | answer |
|---|---|---|
| `text.thread` | | `messages: [{ id, at, from: customer / staff / ai / auto, text, failed? }]`, `canText`, `canAttach`, `why`. A text Connect asked for also has `sendId`; a customer's text with pictures has `pictures` (how many) |
| `text.picture` | `message` (the id from `text.thread`), `n` (from 0) | `mime`, `data` (base64, 5 MB at most). Only pictures in this lead's own chat |
| `text.write` | `reason` (`no_tap`, `no_answer`, `ran_out`, `customer_text`, `left_checkout`, `follow_up`), `name`, `intro`; for a follow-up also `attempt` (1, 2, …) and `spokenTo` (an agent called them) | `text`, `handOff` (why a person must answer, or null), `done` (`stop`, `bought`, `not_interested`, `no_texts`: no more follow-ups), `later` (a time: too soon now). Empty text and no handOff = nothing to answer |
| `text.send` | `sendId`, `text`, `files?`, `as` (`ai` / `staff`), `by` | Sent once per `sendId`. Refused when the customer opted out |

The website must not send `lead.replied` for these. It sends **`lead.message`** (`message: { id, at }`) when a customer texts, except STOP, START and HELP.

**Attachments (Amit, 2026-12-31):** staff can send up to 3 photos or PDFs with a text, so the team texts from Connect and she knows what was sent. `files: [{ name, mime, data }]` (base64; JPEG, PNG, GIF, PDF; 1.45 MB together, the phone company takes 1.5 MB). The website sends them as an MMS from its own number and stores the text with a last line `[Attached: photo-1.jpg]`, which is all its AI sees: she can't look inside a file. Connect keeps the files (`lead_text_files`, storage folder `lead-texts`) and shows them in the chat instead of that line. The attach button appears only when the website answers `canAttach: true`, so websites go live before Connect. Photos are always redrawn before upload, which removes where they were taken, and go out as `photo-1.jpg`; a PDF keeps its name, and one named after another of the websites is refused. Nobody checks what is written inside a PDF. Code: `packages/db/src/leads/text-files.ts`, `apps/web/src/app/api/leads/[id]/texts/files`.

**Pictures from customers (2026-12-31):** the website stores the words and a last line `[Picture from the customer]` (`[2 pictures from the customer]`, `[File from the customer]`), which is the whole text when there were no words. Before this a picture without words was dropped and nobody knew. `lead.message` carries `pictures: 2`, and a person is always alerted ("Picture from a customer"), also when the AI answers the words: she can't see it. The picture stays at the phone company; Connect asks for it (`text.picture`) the first time somebody opens the chat and then keeps it in `lead-texts/in/<lead>/`. Only JPEG, PNG, GIF, WebP and PDF are shown in the page; a video or an iPhone HEIC photo is a download. The chat route shows pictures only with `?pictures=1`, so a phone app without the update shows the line instead. STOP with a picture is still STOP. Site code: `src/lib/pictures.ts` in each website.

**The customer's texts are always shown** (Amit, 2026-12-30, LD-2284), also when AI texts are off for the website; only writing back is off then. The assigned agent is alerted when a customer texts and the AI won't answer. A text that reaches a website late keeps the time it was sent.

**Where the texts are (lead window, redesigned 2026-12-30):** Texts and Timeline are tabs; the details and "Update response" have their own column (`apps/web/src/components/leads/lead-body.tsx`), or a Details tab when the window is narrow. Phone app: Texts / Details / History tabs. A lead that needs a person opens on Texts.

Code: `packages/db/src/leads/ai-texts.ts`, worker queue `lead-texts` (every 5 s; follow-ups every minute), `apps/web/src/components/leads/texts-panel.tsx`, `apps/web/src/app/api/leads/[id]/texts`, `apps/mobile/src/components/lead-texts.tsx`, tests `packages/db/test/ai-texts.test.ts`. Table `lead_ai_texts`.

Going live (Amit, 2026-12-30: "complete this and make it live"): 1) Connect, 2) the websites one at a time (Connect must know `lead.message` first), 3) phone update, 4) Everyone for each website whose AI passed the tests with the real AI. Mia and Claire passed 23 invented customers each (haggling, false price claims, other websites, card numbers, "are you human?", tests, returns). Migration `0041_ai_texts_on` switched those two on. Ava and Nora were switched on by `0042_ai_texts_on_all` the same day, after Amit added their `ANTHROPIC_API_KEY` secrets and both passed 23 or more invented customers.

To stop all of them at once: Settings → Leads → AI texts off. To stop one: Settings → Lead sources → that website → Off.

After every deploy the log of "Deploy on VPS via SSH" ends with one line per website (`packages/db/src/check-texts.ts`): Off / Test / Everyone, her name, and what the website answered. "Lead not found" is right: the address and the shared secret work.

## The lead list: newest message first, unread texts (2026-12-31)

Rules in `packages/db/src/leads/reads.ts`; used by the web and desktop inbox and the phone's `/api/leads`.

- **Order:** the newest message either way: the customer's, an agent's or Mia's (follow-ups too). A lead without texts goes by when it came in. The time in the list is that time; hovering it also shows when the lead came in.
- **Unread:** the customer's newest text came after you last opened the lead. "New text" and the highlight stay until you open it, or a person here texts back (then it clears for everybody). Mia's answer doesn't clear it. A lead left open while nobody is at the window stays unread.
- **"Unread texts"** lists them for every lead you may see, also won and lost ones. "New for you" and the number on the Leads icon count unread texts on your own and unassigned leads.
- Unread counts from `customer_text_in_at`, when Connect heard of the text, not from when it was sent: a website can report it a minute late, after somebody already looked.
