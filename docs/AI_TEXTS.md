# AI texts (live from 2026-12-30, step 2 of the AI texting plan)

When nobody answers a customer, that website's own AI texts them. **Off by default**, twice: Settings → Leads → AI texts (main switch), and per website in Settings → Lead sources (Off / Test / Everyone). Test texts only the phone numbers listed in Settings → Leads.

**Name (Amit, 2026-12-30):** Mia on all four websites (first Mia, Ava, Claire and Nora; one name since migration 0044). Each website gives her its own way of talking. A customer who was already texting with another name keeps that name (`lead_ai_texts.name`). Her first text says "…, the AI assistant". She sends by herself; no agent approves each text.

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

She never texts during a running call timer, a wrong number, an order or checkout, won or lost leads, test leads, leads from before she was switched on, or a customer an agent switched her off for. If an agent taps Call or texts while she is writing, her text is dropped. There is no time window: texts go out day and night (Amit, 2026-12-30). Every request or text gets **one** answer, however long it waited for a person; then she is quiet until the customer writes again (an unanswered call hours later doesn't trigger a second text). An assigned agent has the reply limit, 30 minutes at most, to answer first. A call doesn't answer a text: a lead that began as a text, or a later text, is still answered when the agent only called. After 48 hours without an answer (we were down) nothing goes out. When that website's office is closed, its AI is told so and must not offer or promise a call right now. At most 15 texts per lead per day.

**Catch-up (Amit, 2026-12-30: "48 hours works best"):** whoever still waited for an answer from the 48 hours before go-live gets one text, from 9 AM where they are (`lead_sources.ai_backlog_before`, migration 0043). `readBacklog` first reads each chat from the website, which also knows the texts staff typed in the RingCentral app; the deploy log lists who was still waiting.

**While tap to call is off** nobody can tell whether an agent is on the phone. A lead assigned to an agent is then left to them for the reply limit (15 min), counted from the request or the customer's last text; only after that does she step in. A lead with nobody assigned (off shift) gets her text after 30 s.

**Her text is not a reply.** The reply limit keeps running and the number stays hidden, so a person still calls.

**Hand-off:** discounts, test reports, photos, orders, returns, complaints, uncertain fit, or a customer asking for a person. The agent is alerted at once; managers after 5 minutes if nobody takes it.

**When it fails:** 3 tries with the same id (the website sends each id once), then the agent is alerted.

## Contract: `POST https://<site>/api/connect/texts`
The address is the sync endpoint with `/sync` replaced by `/texts`. Same signing as sync (`docs/LEAD_SYNC_API.md`). Body `{ event, occurredAt, lead: { id }, … }`, answer `{ ok: true, … }`; anything else is a failure.

| event | extra | answer |
|---|---|---|
| `text.thread` | | `messages: [{ id, at, from: customer / staff / ai / auto, text, failed? }]`, `canText`, `canAttach`, `why`. A text Connect asked for also has `sendId` |
| `text.write` | `reason` (`no_tap`, `no_answer`, `ran_out`, `customer_text`), `name`, `intro` | `text`, `handOff` (why a person must answer, or null). Empty text and no handOff = nothing to answer |
| `text.send` | `sendId`, `text`, `files?`, `as` (`ai` / `staff`), `by` | Sent once per `sendId`. Refused when the customer opted out |

The website must not send `lead.replied` for these. It sends **`lead.message`** (`message: { id, at }`) when a customer texts, except STOP, START and HELP.

**Attachments (Amit, 2026-12-31):** staff can send up to 3 photos or PDFs with a text, so the team texts from Connect and she knows what was sent. `files: [{ name, mime, data }]` (base64; JPEG, PNG, GIF, PDF; 1.45 MB together, the phone company takes 1.5 MB). The website sends them as an MMS from its own number and stores the text with a last line `[Attached: photo-1.jpg]`, which is all its AI sees: she can't look inside a file. Connect keeps the files (`lead_text_files`, storage folder `lead-texts`) and shows them in the chat instead of that line. The attach button appears only when the website answers `canAttach: true`, so websites go live before Connect. Photos are always redrawn before upload, which removes where they were taken, and go out as `photo-1.jpg`; a PDF keeps its name, and one named after another of the websites is refused. Nobody checks what is written inside a PDF. Code: `packages/db/src/leads/text-files.ts`, `apps/web/src/app/api/leads/[id]/texts/files`.

**The customer's texts are always shown** (Amit, 2026-12-30, LD-2284), also when AI texts are off for the website; only writing back is off then. The assigned agent is alerted when a customer texts and the AI won't answer. A text that reaches a website late keeps the time it was sent.

**Where the texts are (lead window, redesigned 2026-12-30):** Texts and Timeline are tabs; the details and "Update response" have their own column (`apps/web/src/components/leads/lead-body.tsx`), or a Details tab when the window is narrow. Phone app: Texts / Details / History tabs. A lead that needs a person opens on Texts.

Code: `packages/db/src/leads/ai-texts.ts`, worker queue `lead-texts` (every 5 s), `apps/web/src/components/leads/texts-panel.tsx`, `apps/web/src/app/api/leads/[id]/texts`, `apps/mobile/src/components/lead-texts.tsx`, tests `packages/db/test/ai-texts.test.ts`. Table `lead_ai_texts`.

Going live (Amit, 2026-12-30: "complete this and make it live"): 1) Connect, 2) the websites one at a time (Connect must know `lead.message` first), 3) phone update, 4) Everyone for each website whose AI passed the tests with the real AI. Mia and Claire passed 23 invented customers each (haggling, false price claims, other websites, card numbers, "are you human?", tests, returns). Migration `0041_ai_texts_on` switched those two on. Ava and Nora were switched on by `0042_ai_texts_on_all` the same day, after Amit added their `ANTHROPIC_API_KEY` secrets and both passed 23 or more invented customers.

To stop all of them at once: Settings → Leads → AI texts off. To stop one: Settings → Lead sources → that website → Off.

After every deploy the log of "Deploy on VPS via SSH" ends with one line per website (`packages/db/src/check-texts.ts`): Off / Test / Everyone, her name, and what the website answered. "Lead not found" is right: the address and the shared secret work.
