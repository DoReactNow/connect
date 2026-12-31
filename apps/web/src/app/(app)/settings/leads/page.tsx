import { redirect } from "next/navigation";
import { isAdminRole, withOrg } from "@connect/db";
import { getLeadSettings } from "@connect/db/leads";
import { ActionForm } from "@/components/action-form";
import { card, fieldBase } from "@/components/ui";
import { assignableMembers, KIND_LABEL, requireLeads } from "@/lib/leads";
import { saveLeadSettings } from "../lead-actions";

const DAYS = [[1, "Mon"], [2, "Tue"], [3, "Wed"], [4, "Thu"], [5, "Fri"], [6, "Sat"], [7, "Sun"]] as const;

export default async function LeadSettingsPage() {
  const { org, role } = await requireLeads();
  if (!isAdminRole(role)) redirect("/leads");
  const { s, members } = await withOrg(org.id, async (tx) => ({ s: await getLeadSettings(tx, org.id), members: await assignableMembers(tx, org.id) }));
  const box = "h-4 w-4 accent-[var(--c-brand)]";
  const label = "flex items-center gap-2 text-[14px]";
  const h = "text-[16px] font-bold";
  return (
    <section className={`${card} p-5`}>
      <h1 className="text-[20px] font-bold">Lead settings · {org.name}</h1>
      <p className="mt-1 text-[13px] text-text2">How leads are handled for all websites. Times are India time (IST).</p>
      <ActionForm action={saveLeadSettings} submitLabel="Save settings" className="mt-5 flex flex-col gap-6">
        <fieldset className="flex flex-col gap-2">
          <legend className={h}>Shift hours</legend>
          <div className="flex flex-wrap items-center gap-2 text-[14px]">
            <input aria-label="Shift starts" type="time" name="shiftStart" defaultValue={s.shiftStart} className={`${fieldBase} h-9 w-[120px]`} />
            to
            <input aria-label="Shift ends" type="time" name="shiftEnd" defaultValue={s.shiftEnd} className={`${fieldBase} h-9 w-[120px]`} />
            <span className="text-[13px] text-text2">(an end before the start means the shift runs past midnight)</span>
          </div>
          <div className="flex flex-wrap gap-3">
            {DAYS.map(([d, l]) => (
              <label key={d} className={label}><input className={box} type="checkbox" name="shiftDays" value={d} defaultChecked={s.shiftDays.includes(d)} />{l}</label>
            ))}
          </div>
          <p className="text-[12px] text-muted">A shift belongs to the day it starts: Mon 8 PM – Tue 6 AM is Monday’s shift.</p>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className={h}>New leads</legend>
          <label className={label}><input className={box} type="checkbox" name="notifyAdminsOnNew" defaultChecked={s.notifyAdminsOnNew} />Notify owners and admins about every new lead</label>
          <p className="text-[13px] text-text2">New leads stay <strong>Unassigned</strong> until someone assigns them, unless a website is set to round-robin in Lead sources.</p>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className={h}>Tap to call</legend>
          <label className={label}><input className={box} type="checkbox" name="tapToCall" defaultChecked={Boolean(s.tapToCallSince)} />Hide a new customer’s number until the agent taps Call customer</label>
          <p className="text-[13px] text-text2">The tap shows the number and starts a timer. The agent then taps how the call went. Owners and admins always see the number.</p>
          {([
            ["callTapSeconds", "Call a new lead within", s.callTapSeconds, 10, 600, "seconds"],
            ["callMinutes", "Timer after the tap", s.callMinutes, 2, 60, "minutes"],
            ["callExtendMinutes", "Still talking adds", s.callExtendMinutes, 2, 60, "minutes"],
            ["callAlertMinutes", "Alert managers when a call passes", s.callAlertMinutes, 5, 240, "minutes"],
          ] as const).map(([name, before, value, min, max, unit]) => (
            <label key={name} className="flex flex-wrap items-center gap-2 text-[14px]">
              {before}
              <input type="number" name={name} min={min} max={max} defaultValue={value} className={`${fieldBase} h-9 w-[80px]`} />
              {unit}
            </label>
          ))}
          <p className="text-[12px] text-muted">Managers here are the people alerted when the reply limit is missed, set below.</p>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className={h}>AI texts</legend>
          <label className={label}><input className={box} type="checkbox" name="aiTexts" defaultChecked={Boolean(s.aiTextsSince)} />Let each website’s AI text customers nobody has answered</label>
          <p className="text-[13px] text-text2">She texts when nobody taps Call customer in time, when a call isn’t answered, and when the customer texts back. While tap to call is off, she can’t tell if an agent is on the phone, so she leaves an agent’s lead alone until the reply limit has passed; leads with nobody assigned get a text right away. Discounts, test reports and orders go to the agent. Choose the websites in <a href="/settings/lead-sources" className="font-semibold text-brand-text">Lead sources</a>.</p>
          <label className={label}><input className={box} type="checkbox" name="aiFollowUps" defaultChecked={Boolean(s.aiFollowUpsSince)} />Follow up with customers who went quiet</label>
          <p className="text-[13px] text-text2">Also after an agent’s text or quote: 1, 3, 7, 14, 21, 31, 45, 59 and 80 days after the customer last wrote, in the daytime where they are. It ends when they buy, say stop or no, or the lead is Won or Lost, and starts over when they write again. To stop it for one customer, turn her off on the lead’s Texts tab.</p>
          <label className="flex flex-wrap items-center gap-2 text-[14px]">
            Text a new lead after
            <input type="number" name="aiWaitSeconds" min={15} max={900} defaultValue={s.aiWaitSeconds} className={`${fieldBase} h-9 w-[80px]`} />
            seconds
          </label>
          <label className="flex flex-col gap-1 text-[14px]">
            Test phone numbers
            <textarea name="aiTestPhones" rows={2} defaultValue={s.aiTestPhones.join("\n")} placeholder="(614) 555-0187" className={`${fieldBase} max-w-[320px] py-2`} />
          </label>
          <p className="text-[12px] text-muted">One per line. A website set to Test texts only these numbers.</p>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className={h}>Reply time limit</legend>
          <label className="flex flex-wrap items-center gap-2 text-[14px]">
            First reply within
            <input type="number" name="replyLimitMinutes" min={1} max={240} defaultValue={s.replyLimitMinutes} className={`${fieldBase} h-9 w-[80px]`} />
            minutes
          </label>
          <p className="text-[13px] text-text2">A reply is a staff text or a logged call (automatic and AI texts don’t count). The timer starts when the lead arrives, assigned or not.</p>
          <div className="mt-1 text-[13px] font-semibold">Leads with a timer</div>
          <div className="flex flex-wrap gap-3">
            {Object.entries(KIND_LABEL).map(([k, l]) => (
              <label key={k} className={label}><input className={box} type="checkbox" name="timedKinds" value={k} defaultChecked={s.timedKinds.includes(k)} />{l}</label>
            ))}
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className={h}>When the limit is missed</legend>
          <label className={label}><input className={box} type="checkbox" name="alertOwners" defaultChecked={s.alertOwners} />Alert the owner(s)</label>
          <label className={label}><input className={box} type="checkbox" name="alertAssignee" defaultChecked={s.alertAssignee} />Alert the assigned person</label>
          <div className="text-[13px] font-semibold">Also alert</div>
          <div className="flex flex-wrap gap-3">
            {members.map((m) => (
              <label key={m.userId} className={label}><input className={box} type="checkbox" name="alertUserIds" value={m.userId} defaultChecked={s.alertUserIds.includes(m.userId)} />{m.name || m.email}</label>
            ))}
          </div>
          <label className={label}><input className={box} type="checkbox" name="reassignOnMiss" defaultChecked={s.reassignOnMiss} />Move the lead to the next on-shift person in that website’s rotation</label>
          <label className="flex flex-wrap items-center gap-2 text-[14px]">
            Repeat every
            <input type="number" name="repeatEveryMinutes" min={0} max={240} defaultValue={s.repeatEveryMinutes ?? 0} className={`${fieldBase} h-9 w-[80px]`} />
            minutes until someone replies (0 = alert once)
          </label>
        </fieldset>
      </ActionForm>
    </section>
  );
}
