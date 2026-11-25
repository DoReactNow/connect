import { and, desc, eq } from "drizzle-orm";
import { getDb, schema, withOrg } from "@connect/db";
import { tzLabel } from "@connect/shared";
import { DEFAULT_PUSH_OFF, isPushOptIn, type NotifyType } from "@connect/db/people";
import { ActionButton, ActionForm } from "@/components/action-form";
import { Icon, type IconName } from "@/components/icons";
import { PushControls } from "@/components/push-controls";
import { PageHead, Pill, Section, SRow, type Tone } from "@/components/settings-ui";
import { SaveSwitch, Switch } from "@/components/switch";
import { fieldBase } from "@/components/ui";
import { requireOrg } from "@/lib/session";
import { sendTestNotification } from "../../actions";
import { agoShort, deviceLabel } from "../device-label";
import { saveNotificationPrefs, setNotifyCell, setNotifyFlag } from "../notification-actions";
import { KeywordChips } from "./keyword-chips";

export const dynamic = "force-dynamic";

const DAYS = [[1, "Mon"], [2, "Tue"], [3, "Wed"], [4, "Thu"], [5, "Fri"], [6, "Sat"], [7, "Sun"]] as const;

/** Rows of the Desktop / Mobile / Email grid (board SetNotifications → "Notify me about"). */
const TYPES: { key: NotifyType; label: string; desc?: string; email?: boolean }[] = [
  { key: "dms", label: "Direct messages", desc: "New DMs and group messages", email: true },
  { key: "mentions", label: "Mentions", desc: "@you, @here and @channel", email: true },
  { key: "threadReplies", label: "Thread replies", desc: "Only threads you started, replied to or were mentioned in" },
  { key: "allChannelMessages", label: "Every message in my channels", desc: "Noisy — muted channels are skipped" },
  { key: "taskAssigned", label: "Task assigned to me", desc: "Also when a task you made is done, or a blocked task is free" },
  { key: "taskDueSoon", label: "Task due soon", desc: "1 hour before the due time" },
  { key: "taskOverdue", label: "Task overdue", desc: "Once, at 10:00 AM the next day (your time zone)" },
  { key: "taskComments", label: "Task comments", desc: "Comments and @mentions on tasks you’re on or watch" },
  { key: "taskReview", label: "Task reviews", desc: "Ready for your review, approved or sent back" },
  { key: "reactions", label: "Reactions to my messages", desc: "Always in Activity → Reactions; pushes are off unless you turn them on" },
];

export default async function NotificationSettings() {
  const { org, user } = await requireOrg();
  const db = getDb();
  const [p, webSubs, phones] = await Promise.all([
    withOrg(org.id, (tx) => tx.query.notificationPrefs.findFirst({ where: and(eq(schema.notificationPrefs.organizationId, org.id), eq(schema.notificationPrefs.userId, user.id)) })),
    db.select().from(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.userId, user.id)).orderBy(desc(schema.pushSubscriptions.createdAt)),
    db.select().from(schema.mobileDevices).where(eq(schema.mobileDevices.userId, user.id)).orderBy(desc(schema.mobileDevices.lastSeenAt)),
  ]);
  const defaults: Record<NotifyType, boolean> = { dms: true, mentions: true, threadReplies: true, keywords: true, allChannelMessages: false, taskAssigned: true, taskDueSoon: true, taskOverdue: true, taskComments: true, taskReview: true, reactions: true };
  const master = (k: NotifyType) => (k === "keywords" ? true : ((p?.[k as keyof typeof p] as boolean | undefined) ?? defaults[k]));
  const cell = (k: NotifyType, device: "desktop" | "mobile") =>
    (isPushOptIn(k) || master(k)) && !(((device === "desktop" ? p?.desktopOff : p?.mobileOff) ?? DEFAULT_PUSH_OFF) as readonly string[]).includes(k);
  const s = {
    keywords: p?.keywords ?? [],
    emailMissed: p?.emailMissed ?? false,
    dndEnabled: p?.dndEnabled ?? false,
    dndStart: p?.dndStart ?? "22:00",
    dndEnd: p?.dndEnd ?? "08:00",
    dndDays: p?.dndDays ?? [1, 2, 3, 4, 5, 6, 7],
  };
  const col = "w-9 text-center";

  type Dev = { id: string; icon: IconName; name: string; kind: string; last: string; status: string; tone: Tone };
  const devices: Dev[] = [
    ...phones.map((d): Dev => ({
      id: d.id,
      icon: "phone",
      name: d.deviceName || (d.platform === "ios" ? "iPhone" : "Android phone"),
      kind: d.platform === "ios" ? "iPhone app" : "Android app",
      last: d.lastSuccessAt ? `Last delivered ${agoShort(d.lastSuccessAt)}` : `Signed in ${agoShort(d.lastSeenAt)} · nothing delivered yet`,
      ...(d.lastError ? { status: "Not receiving", tone: "danger" as const } : d.lastSuccessAt ? { status: "Healthy", tone: "success" as const } : { status: "Waiting", tone: "neutral" as const }),
    })),
    ...webSubs.map((w): Dev => {
      const label = deviceLabel(w.userAgent);
      const stale = w.lastSuccessAt && Date.now() - w.lastSuccessAt.getTime() > 14 * 864e5;
      return {
        id: w.id,
        icon: /Desktop app/.test(label) ? "monitor" : "globe",
        name: label,
        kind: /Desktop app/.test(label) ? "Desktop" : "Web",
        last: w.lastSuccessAt ? `Last delivered ${agoShort(w.lastSuccessAt)}` : `Turned on ${agoShort(w.createdAt)} · nothing delivered yet`,
        ...(stale ? { status: "Delayed", tone: "warning" as const } : w.lastSuccessAt ? { status: "Healthy", tone: "success" as const } : { status: "Waiting", tone: "neutral" as const }),
      };
    }),
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHead title="Notifications" subtitle={`Personal settings · apply to you only, in ${org.name}`} />

      <Section title="Notify me about" desc="Choose where each type reaches you. Turn both Desktop and Mobile off to stop that type completely.">
        <div className="flex justify-end gap-[22px] pt-1.5 text-[11px] font-bold tracking-[.04em] text-text2 uppercase" aria-hidden>
          <span className={col}>Desk.</span><span className={col}>Mobile</span><span className={col}>Email</span>
        </div>
        {TYPES.map((t, i) => (
          <SRow key={t.key} label={t.label} desc={t.desc} last={i === TYPES.length - 1}>
            <div className="flex gap-[22px]">
              <span className={`${col} flex justify-center`}><SaveSwitch on={cell(t.key, "desktop")} action={setNotifyCell.bind(null, t.key, "desktop")} label={`${t.label} on desktop and web`} /></span>
              <span className={`${col} flex justify-center`}><SaveSwitch on={cell(t.key, "mobile")} action={setNotifyCell.bind(null, t.key, "mobile")} label={`${t.label} on the phone app`} /></span>
              <span className={`${col} flex justify-center`}>
                {t.email ? <SaveSwitch on={s.emailMissed} action={setNotifyFlag.bind(null, "emailMissed")} label={`${t.label} by email (summary if unread for 2 hours)`} title="One email summary of DMs and mentions still unread after 2 hours" /> : <span className="text-[13px] text-muted" title="No email for this type">—</span>}
              </span>
            </div>
          </SRow>
        ))}
        <SRow label="Show reactions in Activity" desc="Someone reacted to a message you sent" last>
          <SaveSwitch on={p?.reactions ?? true} action={setNotifyFlag.bind(null, "reactions")} label="Show reactions to my messages in Activity" />
        </SRow>
        <p className="mt-2 text-[12px] text-muted">Email is one summary of direct messages and mentions you haven’t read for 2 hours. Lead alerts (new lead, past the reply limit) are set by your admin in Settings → Leads and always reach you.</p>
      </Section>

      <Section title="Keyword alerts" desc="Get notified when these words appear in any channel you’re in.">
        <KeywordChips initial={s.keywords} />
        <div className="mt-3 flex items-center gap-4 text-[13px] text-text2">
          <span className="flex-1">Keyword alerts on desktop / phone</span>
          <SaveSwitch on={cell("keywords", "desktop")} action={setNotifyCell.bind(null, "keywords", "desktop")} label="Keyword alerts on desktop and web" />
          <SaveSwitch on={cell("keywords", "mobile")} action={setNotifyCell.bind(null, "keywords", "mobile")} label="Keyword alerts on the phone app" />
        </div>
      </Section>

      <div className="flex flex-col gap-4 lg:flex-row">
        <Section className="flex-1" title="Do not disturb schedule" desc={`During these hours desktop and phone notifications are paused (${tzLabel(p?.timezone ?? "Asia/Kolkata")}). Messages still arrive in Connect.`}>
          <SRow label="Pause notifications on a schedule">
            <SaveSwitch on={s.dndEnabled} action={setNotifyFlag.bind(null, "dndEnabled")} label="Pause notifications on a schedule" />
          </SRow>
          <ActionForm action={saveNotificationPrefs} submitLabel="Save hours" className="pt-3">
            <div className="flex flex-wrap items-center gap-2 text-[14px]">
              <input aria-label="Do not disturb from" type="time" name="dndStart" defaultValue={s.dndStart} className={`${fieldBase} h-9 w-[120px] tnum`} /> to
              <input aria-label="Do not disturb until" type="time" name="dndEnd" defaultValue={s.dndEnd} className={`${fieldBase} h-9 w-[120px] tnum`} />
            </div>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
              {DAYS.map(([d, l]) => <label key={d} className="flex items-center gap-1.5 text-[13px] font-semibold"><input type="checkbox" name="dndDays" value={d} defaultChecked={s.dndDays.includes(d)} className="h-4 w-4 accent-[var(--c-brand)]" />{l}</label>)}
            </div>
          </ActionForm>
          <div className="mt-2 border-t border-border">
            <SRow label="Allow urgent messages through" desc="Lead alerts (new lead, past the reply limit) always reach you, even during Do not disturb. This can’t be turned off." last>
              <Switch checked disabled label="Allow urgent messages through (always on)" title="Always on" />
            </SRow>
          </div>
        </Section>

        <Section className="flex-1" title="Delivery">
          <SRow label="Email me a summary of missed messages" desc="Direct messages and mentions unread for 2 hours" last>
            <SaveSwitch on={s.emailMissed} action={setNotifyFlag.bind(null, "emailMissed")} label="Email me a summary of missed messages" />
          </SRow>
          <div className="mt-2 border-t border-border pt-3">
            <div className="text-[14px] font-semibold">This browser</div>
            <p className="mt-0.5 mb-3 text-[13px] text-text2">Desktop notifications are switched on per browser or computer.</p>
            <PushControls vapidPublicKey={process.env.VAPID_PUBLIC_KEY ?? ""} sendTest={sendTestNotification} />
          </div>
        </Section>
      </div>

      <Section title="Notification health" desc="Every device where you turned on notifications, and whether the last one got through." right={devices.length > 0 ? <ActionButton action={sendTestNotification} label="Test all devices" /> : undefined}>
        {devices.length === 0 ? (
          <p className="py-3 text-[13px] text-muted">No devices yet. Turn on desktop notifications above, or sign in to the phone app.</p>
        ) : (
          <ul>
            {devices.map((d) => (
              <li key={d.id} className="flex items-center gap-3 border-b border-border py-3 last:border-0">
                <span className="flex h-9 w-9 flex-none items-center justify-center rounded-[10px] bg-hover text-text2"><Icon name={d.icon} size={18} /></span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[14px] font-semibold">{d.name} <span className="font-normal text-text2">· {d.kind}</span></span>
                  <span className="tnum truncate text-[12px] text-muted">{d.last}</span>
                </span>
                <Pill tone={d.tone}>{d.status}</Pill>
              </li>
            ))}
          </ul>
        )}
        {phones.some((d) => d.lastError) && (
          <div className="mt-3 flex gap-2.5 rounded-[10px] bg-danger-tint p-3 text-[13px] text-danger">
            <Icon name="alert" size={17} strokeWidth={2} />
            <span className="flex-1">A phone isn’t receiving notifications. Open the Connect app on it and allow notifications in the phone’s settings, then send a test.</span>
          </div>
        )}
      </Section>
    </div>
  );
}
