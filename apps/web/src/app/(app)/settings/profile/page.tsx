import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { getDb, ROLE_LABELS, schema, withOrg } from "@connect/db";
import { TIMEZONES } from "@connect/shared";
import { ActionForm } from "@/components/action-form";
import { card, field } from "@/components/ui";
import { ProfilePassword } from "@/components/profile-password";
import { DeleteAccount } from "@/components/delete-account";
import { requireOrg } from "@/lib/session";
import { saveProfile } from "../../../profile-actions";
import { savePersonal } from "../org-actions";
import { getT } from "@/lib/i18n/server";

export default async function ProfilePage() {
  const { user, org, role } = await requireOrg();
  const t = await getT();
  const prefs = await getDb().query.userPrefs.findFirst({ where: eq(schema.userPrefs.userId, user.id) });
  const prof = await withOrg(org.id, (tx) => tx.query.memberProfiles.findFirst({ where: and(eq(schema.memberProfiles.organizationId, org.id), eq(schema.memberProfiles.userId, user.id)) }));
  const tz = prefs?.timezone ?? "Asia/Kolkata";
  const hasPassword = Boolean(await getDb().query.accounts.findFirst({ where: and(eq(schema.accounts.userId, user.id), eq(schema.accounts.providerId, "credential")), columns: { id: true } }));
  return (
    <div className="flex max-w-xl flex-col gap-4">
    <section className={`${card} p-5`}>
      <h1 className="text-[20px] font-bold">{t("settings.profile.title")}</h1>
      <p className="mt-1 text-[13px] text-text2">{t("settings.profile.intro")}</p>
      <ActionForm action={saveProfile} submitLabel={t("settings.profile.saveProfile")} className="mt-5 flex flex-col gap-3">
        <label htmlFor="name" className="text-[13px] font-semibold">{t("settings.profile.fullName")}</label>
        <input id="name" name="name" defaultValue={user.name} autoComplete="name" className={`${field} h-10 text-sm`} />
        <dl className="mt-2 grid gap-2 text-[14px]">
          <div><dt className="text-[12px] font-semibold text-muted">{t("settings.profile.email")}</dt><dd>{user.email}</dd></div>
          <div><dt className="text-[12px] font-semibold text-muted">{t("settings.profile.roleIn", { org: org.name })}</dt><dd>{ROLE_LABELS[role] ?? role} <span className="text-[12px] text-muted">{t("settings.profile.roleNote")}</span></dd></div>
        </dl>
      </ActionForm>
    </section>
    <section className={`${card} p-5`}>
      <h2 className="text-[16px] font-bold">{t("settings.profile.appearanceTitle")}</h2>
      <p className="mt-1 text-[13px] text-text2">{t("settings.profile.appearanceBody", { tz: TIMEZONES.find((z) => z.id === tz)?.label ?? tz })} <Link href="/settings/appearance" className="font-semibold text-brand-text">{t("settings.profile.appearanceLink")}</Link>.</p>
    </section>
    <section className={`${card} p-5`}>
      <h2 className="text-[16px] font-bold">{t("settings.profile.password")}</h2>
      <p className="mt-1 text-[13px] text-text2">{hasPassword ? t("settings.profile.hasPassword") : t("settings.profile.noPassword")} {t("settings.profile.passwordCode")}</p>
      <ProfilePassword email={user.email} hasPassword={hasPassword} />
    </section>
    <section className={`${card} p-5`}>
      <h2 className="text-[16px] font-bold">{t("settings.profile.jobTitle")}</h2>
      <p className="mt-1 text-[13px] text-text2">{t("settings.profile.jobTitleBody")}</p>
      <ActionForm action={savePersonal} submitLabel={t("common.save")} className="mt-4 flex flex-col gap-3">
        <input type="hidden" name="timezone" value={tz} />
        <label htmlFor="title" className="text-[13px] font-semibold">{t("settings.profile.jobTitle")} <span className="font-normal text-muted">({t("common.optional")})</span></label>
        <input id="title" name="title" defaultValue={prof?.title ?? ""} placeholder={t("settings.profile.jobTitlePlaceholder")} className={`${field} h-10 text-sm`} />
      </ActionForm>
    </section>
    <section className={`${card} p-5`}>
      <h2 className="text-[16px] font-bold">{t("settings.profile.deleteTitle")}</h2>
      <p className="mt-1 text-[13px] text-text2">{t("settings.profile.deleteBody")} <Link href="/delete-account" className="font-semibold text-brand-text">{t("settings.profile.whatHappens")}</Link></p>
      <DeleteAccount email={user.email} />
    </section>
    </div>
  );
}
