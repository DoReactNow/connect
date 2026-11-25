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
import { deviceLabel } from "../device-label";
import { saveNotificationPrefs, setNotifyCell, setNotifyFlag } from "../notification-actions";
import { KeywordChips } from "./keyword-chips";
import { getT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

const DAYS = [[1, "mon"], [2, "tue"], [3, "wed"], [4, "thu"], [5, "fri"], [6, "sat"], [7, "sun"]] as const;

/** Rows of the Desktop / Mobile / Email grid (board SetNotifications → "Notify me about"). */
const TYPE_KEYS = ["dms", "mentions", "threadReplies", "allChannelMessages", "taskAssigned", "taskDueSoon", "taskOverdue", "taskComments", "taskReview", "reactions"] as const;
const EMAIL_TYPES: readonly NotifyType[] = ["dms", "mentions"];

export default async function NotificationSettings() {
  const { org, user } = await requireOrg();
  const t = await getT();
  const TYPES = TYPE_KEYS.map((key) => ({ key: key as NotifyType, label: t(`settings.notif.types.${key}`), desc: t(`settings.notif.types.${key}Desc`), email: EMAIL_TYPES.includes(key) }));
  const ago = (d: Date | null | undefined) => {
    if (!d) return null;
    const m = Math.round((Date.now() - d.getTime()) / 60000);
    if (m < 1) return t("settings.notif.agoJustNow");
    if (m < 60) return t("settings.notif.agoMin", { count: m });
    if (m < 1440) return t("settings.notif.agoHour", { count: Math.round(m / 60) });
    const days = Math.round(m / 1440);
    return days === 1 ? t("settings.notif.agoYesterday") : t("settings.notif.agoDays", { count: days });
  };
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
      name: d.deviceName || (d.platform === "ios" ? "iPhone" : t("settings.notif.androidPhone")),
      kind: d.platform === "ios" ? t("settings.notif.iphoneApp") : t("settings.notif.androidApp"),
      last: d.lastSuccessAt ? t("settings.notif.lastDelivered", { ago: ago(d.lastSuccessAt) }) : t("settings.notif.signedInNothing", { ago: ago(d.lastSeenAt) }),
      ...(d.lastError ? { status: t("settings.notif.notReceiving"), tone: "danger" as const } : d.lastSuccessAt ? { status: t("settings.notif.healthy"), tone: "success" as const } : { status: t("settings.notif.waiting"), tone: "neutral" as const }),
    })),
    ...webSubs.map((w): Dev => {
      const label = deviceLabel(w.userAgent);
      const stale = w.lastSuccessAt && Date.now() - w.lastSuccessAt.getTime() > 14 * 864e5;
      return {
        id: w.id,
        icon: /Desktop app/.test(label) ? "monitor" : "globe",
        name: label,
        kind: /Desktop app/.test(label) ? t("settings.notif.desktop") : t("settings.notif.web"),
        last: w.lastSuccessAt ? t("settings.notif.lastDelivered", { ago: ago(w.lastSuccessAt) }) : t("settings.notif.turnedOnNothing", { ago: ago(w.createdAt) }),
        ...(stale ? { status: t("settings.notif.delayed"), tone: "warning" as const } : w.lastSuccessAt ? { status: t("settings.notif.healthy"), tone: "success" as const } : { status: t("settings.notif.waiting"), tone: "neutral" as const }),
      };
    }),
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHead title={t("settings.notif.title")} subtitle={t("settings.notif.subtitle", { org: org.name })} />

      <Section title={t("settings.notif.notifyAbout")} desc={t("settings.notif.notifyAboutDesc")}>
        <div className="flex justify-end gap-[22px] pt-1.5 text-[11px] font-bold tracking-[.04em] text-text2 uppercase" aria-hidden>
          <span className={col}>{t("settings.notif.colDesk")}</span><span className={col}>{t("settings.notif.colMobile")}</span><span className={col}>{t("settings.notif.colEmail")}</span>
        </div>
        {TYPES.map((ty, i) => (
          <SRow key={ty.key} label={ty.label} desc={ty.desc} last={i === TYPES.length - 1}>
            <div className="flex gap-[22px]">
              <span className={`${col} flex justify-center`}><SaveSwitch on={cell(ty.key, "desktop")} action={setNotifyCell.bind(null, ty.key, "desktop")} label={t("settings.notif.onDesktop", { label: ty.label })} /></span>
              <span className={`${col} flex justify-center`}><SaveSwitch on={cell(ty.key, "mobile")} action={setNotifyCell.bind(null, ty.key, "mobile")} label={t("settings.notif.onPhone", { label: ty.label })} /></span>
              <span className={`${col} flex justify-center`}>
                {ty.email ? <SaveSwitch on={s.emailMissed} action={setNotifyFlag.bind(null, "emailMissed")} label={t("settings.notif.byEmail", { label: ty.label })} title={t("settings.notif.emailTitle")} /> : <span className="text-[13px] text-muted" title={t("settings.notif.noEmail")}>—</span>}
              </span>
            </div>
          </SRow>
        ))}
        <SRow label={t("settings.notif.showReactions")} desc={t("settings.notif.showReactionsDesc")} last>
          <SaveSwitch on={p?.reactions ?? true} action={setNotifyFlag.bind(null, "reactions")} label={t("settings.notif.showReactionsLabel")} />
        </SRow>
        <p className="mt-2 text-[12px] text-muted">{t("settings.notif.emailNote")}</p>
      </Section>

      <Section title={t("settings.notif.keywords")} desc={t("settings.notif.keywordsDesc")}>
        <KeywordChips initial={s.keywords} />
        <div className="mt-3 flex items-center gap-4 text-[13px] text-text2">
          <span className="flex-1">{t("settings.notif.keywordsWhere")}</span>
          <SaveSwitch on={cell("keywords", "desktop")} action={setNotifyCell.bind(null, "keywords", "desktop")} label={t("settings.notif.keywordsDesktop")} />
          <SaveSwitch on={cell("keywords", "mobile")} action={setNotifyCell.bind(null, "keywords", "mobile")} label={t("settings.notif.keywordsPhone")} />
        </div>
      </Section>

      <div className="flex flex-col gap-4 lg:flex-row">
        <Section className="flex-1" title={t("settings.notif.dnd")} desc={t("settings.notif.dndDesc", { tz: tzLabel(p?.timezone ?? "Asia/Kolkata") })}>
          <SRow label={t("settings.notif.dndPause")}>
            <SaveSwitch on={s.dndEnabled} action={setNotifyFlag.bind(null, "dndEnabled")} label={t("settings.notif.dndPause")} />
          </SRow>
          <ActionForm action={saveNotificationPrefs} submitLabel={t("settings.notif.saveHours")} className="pt-3">
            <div className="flex flex-wrap items-center gap-2 text-[14px]">
              <input aria-label={t("settings.notif.dndFrom")} type="time" name="dndStart" defaultValue={s.dndStart} className={`${fieldBase} h-9 w-[120px] tnum`} /> {t("settings.notif.to")}
              <input aria-label={t("settings.notif.dndUntil")} type="time" name="dndEnd" defaultValue={s.dndEnd} className={`${fieldBase} h-9 w-[120px] tnum`} />
            </div>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
              {DAYS.map(([d, l]) => <label key={d} className="flex items-center gap-1.5 text-[13px] font-semibold"><input type="checkbox" name="dndDays" value={d} defaultChecked={s.dndDays.includes(d)} className="h-4 w-4 accent-[var(--c-brand)]" />{t(`settings.notif.days.${l}`)}</label>)}
            </div>
          </ActionForm>
          <div className="mt-2 border-t border-border">
            <SRow label={t("settings.notif.urgent")} desc={t("settings.notif.urgentDesc")} last>
              <Switch checked disabled label={t("settings.notif.urgentLabel")} title={t("settings.notif.alwaysOn")} />
            </SRow>
          </div>
        </Section>

        <Section className="flex-1" title={t("settings.notif.delivery")}>
          <SRow label={t("settings.notif.emailSummary")} desc={t("settings.notif.emailSummaryDesc")} last>
            <SaveSwitch on={s.emailMissed} action={setNotifyFlag.bind(null, "emailMissed")} label={t("settings.notif.emailSummary")} />
          </SRow>
          <div className="mt-2 border-t border-border pt-3">
            <div className="text-[14px] font-semibold">{t("settings.notif.thisBrowser")}</div>
            <p className="mt-0.5 mb-3 text-[13px] text-text2">{t("settings.notif.thisBrowserDesc")}</p>
            <PushControls vapidPublicKey={process.env.VAPID_PUBLIC_KEY ?? ""} sendTest={sendTestNotification} />
          </div>
        </Section>
      </div>

      <Section title={t("settings.notif.health")} desc={t("settings.notif.healthDesc")} right={devices.length > 0 ? <ActionButton action={sendTestNotification} label={t("settings.notif.testAll")} /> : undefined}>
        {devices.length === 0 ? (
          <p className="py-3 text-[13px] text-muted">{t("settings.notif.noDevices")}</p>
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
            <span className="flex-1">{t("settings.notif.phoneNotReceiving")}</span>
          </div>
        )}
      </Section>
    </div>
  );
}
