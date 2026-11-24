import { and, eq } from "drizzle-orm";
import { schema, withOrg } from "@connect/db";
import { ActionForm } from "@/components/action-form";
import { PushControls } from "@/components/push-controls";
import { card, fieldBase } from "@/components/ui";
import { requireOrg } from "@/lib/session";
import { sendTestNotification } from "../../actions";
import { saveNotificationPrefs } from "../notification-actions";
import { saveTaskNotificationPrefs } from "../org-actions";

const DAYS = [[1, "Mon"], [2, "Tue"], [3, "Wed"], [4, "Thu"], [5, "Fri"], [6, "Sat"], [7, "Sun"]] as const;

export default async function NotificationSettings() {
  const { org, user } = await requireOrg();
  const p = await withOrg(org.id, (tx) => tx.query.notificationPrefs.findFirst({ where: and(eq(schema.notificationPrefs.organizationId, org.id), eq(schema.notificationPrefs.userId, user.id)) }));
  const s = p ?? { dms: true, mentions: true, threadReplies: true, allChannelMessages: false, keywords: [], emailMissed: false, dndEnabled: false, dndStart: "22:00", dndEnd: "08:00", dndDays: [1, 2, 3, 4, 5, 6, 7] };
  const t = { taskAssigned: p?.taskAssigned ?? true, taskDueSoon: p?.taskDueSoon ?? true, taskOverdue: p?.taskOverdue ?? true, taskComments: p?.taskComments ?? true, taskReview: p?.taskReview ?? true };
  const box = "h-4 w-4 accent-[var(--c-brand)]";
  const row = "flex items-start gap-3 text-[14px]";
  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <section className={`${card} p-5`}>
        <h1 className="text-[20px] font-bold">Notifications</h1>
        <p className="mt-1 text-[13px] text-text2">Personal settings — they apply to you only, in {org.name}.</p>
        <ActionForm action={saveNotificationPrefs} submitLabel="Save" className="mt-5 flex flex-col gap-6">
          <fieldset className="flex flex-col gap-3">
            <legend className="text-[16px] font-bold">Notify me about</legend>
            <label className={row}><input type="checkbox" name="dms" defaultChecked={s.dms} className={box} /><span><strong>Direct messages</strong><br /><span className="text-[13px] text-text2">New DMs and group messages</span></span></label>
            <label className={row}><input type="checkbox" name="mentions" defaultChecked={s.mentions} className={box} /><span><strong>Mentions</strong><br /><span className="text-[13px] text-text2">@you, @here and @channel</span></span></label>
            <label className={row}><input type="checkbox" name="threadReplies" defaultChecked={s.threadReplies} className={box} /><span><strong>Thread replies</strong><br /><span className="text-[13px] text-text2">Only threads you started, replied to or were mentioned in</span></span></label>
            <label className={row}><input type="checkbox" name="allChannelMessages" defaultChecked={s.allChannelMessages} className={box} /><span><strong>Every message in my channels</strong><br /><span className="text-[13px] text-text2">Noisy — muted channels are skipped</span></span></label>
            <label className="flex flex-col gap-1 text-[14px]">
              <strong>Keyword alerts</strong>
              <span className="text-[13px] text-text2">Get notified when these words appear in any channel you’re in (comma separated).</span>
              <input name="keywords" defaultValue={s.keywords.join(", ")} placeholder="refund, urgent, transmission" className={`${fieldBase} h-9 w-full`} />
            </label>
            <p className="text-[12px] text-muted">Lead alerts (new lead, past the reply limit) are set by your admin in Settings → Leads.</p>
          </fieldset>

          <fieldset className="flex flex-col gap-3">
            <legend className="text-[16px] font-bold">Do not disturb schedule</legend>
            <label className={row}><input type="checkbox" name="dndEnabled" defaultChecked={s.dndEnabled} className={box} /><span>Pause desktop notifications during these hours (IST). Messages still arrive in Connect; lead alerts always go through.</span></label>
            <div className="flex flex-wrap items-center gap-2 text-[14px]">
              <input aria-label="Do not disturb from" type="time" name="dndStart" defaultValue={s.dndStart} className={`${fieldBase} h-9 w-[120px]`} /> to
              <input aria-label="Do not disturb until" type="time" name="dndEnd" defaultValue={s.dndEnd} className={`${fieldBase} h-9 w-[120px]`} />
            </div>
            <div className="flex flex-wrap gap-3">
              {DAYS.map(([d, l]) => <label key={d} className="flex items-center gap-1.5 text-[14px]"><input type="checkbox" name="dndDays" value={d} defaultChecked={s.dndDays.includes(d)} className={box} />{l}</label>)}
            </div>
          </fieldset>

          <fieldset className="flex flex-col gap-3">
            <legend className="text-[16px] font-bold">Email</legend>
            <label className={row}><input type="checkbox" name="emailMissed" defaultChecked={s.emailMissed} className={box} /><span>Email me a summary of mentions and direct messages still unread after 2 hours</span></label>
          </fieldset>
        </ActionForm>
      </section>
      <section className={`${card} p-5`}>
        <h2 className="text-[16px] font-bold">Tasks</h2>
        <p className="mt-1 text-[13px] text-text2">Reminders arrive 1 hour before a task is due, and at 10:00 (your time zone, set in My profile) the day after it’s overdue.</p>
        <ActionForm action={saveTaskNotificationPrefs} submitLabel="Save" className="mt-4 flex flex-col gap-3">
          <label className={row}><input type="checkbox" name="taskAssigned" defaultChecked={t.taskAssigned} className={box} /><span><strong>Assigned to me</strong></span></label>
          <label className={row}><input type="checkbox" name="taskDueSoon" defaultChecked={t.taskDueSoon} className={box} /><span><strong>Due in 1 hour</strong></span></label>
          <label className={row}><input type="checkbox" name="taskOverdue" defaultChecked={t.taskOverdue} className={box} /><span><strong>Overdue</strong></span></label>
          <label className={row}><input type="checkbox" name="taskComments" defaultChecked={t.taskComments} className={box} /><span><strong>Comments and @mentions</strong> <span className="text-[13px] text-text2">on tasks I’m on or watch</span></span></label>
          <label className={row}><input type="checkbox" name="taskReview" defaultChecked={t.taskReview} className={box} /><span><strong>Reviews</strong> <span className="text-[13px] text-text2">— ready for my review, approved or sent back</span></span></label>
        </ActionForm>
      </section>
      <section className={`${card} p-5`}>
        <h2 className="text-[16px] font-bold">This device</h2>
        <p className="mt-1 mb-4 text-[13px] text-text2">Desktop notifications are switched on per browser / computer.</p>
        <PushControls vapidPublicKey={process.env.VAPID_PUBLIC_KEY ?? ""} sendTest={sendTestNotification} />
      </section>
    </div>
  );
}
