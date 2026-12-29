# Tap to call (built 2026-12-29, step 1 of the AI texting plan)

Agents call from Vonage landlines with no API, so Connect can't see a call. They tell it instead. **Off by default:** Settings → Leads → Tap to call.

- **Hidden number.** Until the customer has a first reply, only owners, admins and the person who tapped see the phone number. It is also taken out of the customer's note, history, alerts, search results, lists, exports, the API, MCP and follow-up tasks. Agents can still *search* by a number (to find who is ringing in), but the result doesn't show it. Email addresses are not hidden. Outgoing webhooks (set up by an admin) still carry the number.
- **Call customer / They called us** shows the number, records the tap, starts a 5-minute timer that everyone who can open the lead sees.
- **Answers:** Spoke to them (first reply by phone, status → Contacted), No answer (not a reply: the reply limit keeps running), Still talking (+10 min), Wrong number (reply limit stops, managers told). Saving a new status also answers the call.
- **Alerts:** 1 min before the end → the agent. Ran out → the agent and managers. Past 30 min → managers once. Managers = the people alerted on a missed reply limit.
- **Reply limit** waits while a call is running, so a lead is never moved off someone who is talking.
- **Reassigning** ends the call and hides the number again.
- **Report:** Leads → Dashboard → Calls by salesperson (shown while switched on).
- Tapping never texts the customer. AI texts are separate: `docs/AI_TEXTS.md`.

Code: `packages/db/src/leads/calls.ts` (rules + worker job, every 10 s), `access.ts` (`mustTapToSee`, `maskLead`, `maskLeadNames`), `apps/web/src/components/leads/call-panel.tsx`, `apps/mobile/src/components/lead-call.tsx`, tests `packages/db/test/tap-to-call.test.ts`. Table `lead_calls`; the latest call is copied onto `leads.call_*`. Any new place that shows a lead's name, phone or note must go through `maskLead` / `maskLeadNames`.

Going live: 1) website deploy, 2) phone app update (`sh apps/mobile/scripts/ota.sh "Tap to call"`), 3) tell the agents, 4) switch it on. An old phone app shows no number and no Call customer button for new leads, so do 2 before 4.
