import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { getDb, ROLE_LABELS, schema, withOrg } from "@connect/db";
import { departmentsIn, myOfficeProfile, myStatus } from "@connect/db/people";
import { TIMEZONES } from "@connect/shared";
import { card } from "@/components/ui";
import { ProfilePassword } from "@/components/profile-password";
import { DeleteAccount } from "@/components/delete-account";
import { requireOrg } from "@/lib/session";
import { getT } from "@/lib/i18n/server";
import { ProfileEditor } from "./profile-editor";

/**
 * Settings → Profile (office profile, 2026-11-25): photo, name, work details, contact details with "who can see it",
 * About and birthday — then password and delete account. Data: /api/me/profile's helpers (packages/db people/profile.ts).
 */
export default async function ProfilePage() {
  const { user, org, role } = await requireOrg();
  const t = await getT();
  const db = getDb();
  const prefs = await db.query.userPrefs.findFirst({ where: eq(schema.userPrefs.userId, user.id) });
  const { office, departments, status } = await withOrg(org.id, async (tx) => ({
    office: await myOfficeProfile(tx, org.id, user.id),
    departments: await departmentsIn(tx, org.id),
    status: await myStatus(tx, org.id, user.id),
  }));
  const hasPassword = Boolean(await db.query.accounts.findFirst({ where: and(eq(schema.accounts.userId, user.id), eq(schema.accounts.providerId, "credential")), columns: { id: true } }));
  const { locations, ...fields } = office;
  return (
    <div className="mx-auto flex w-full max-w-[720px] flex-col gap-4">
      <div>
        <h1 className="text-[22px] leading-[28px] font-bold">{t("settings.profile.title")}</h1>
        <p className="mt-1 text-[13px] text-text2">{t("settings.profile.intro")}</p>
      </div>
      <ProfileEditor
        userId={user.id}
        email={user.email}
        image={user.image ?? null}
        orgName={org.name}
        roleLabel={ROLE_LABELS[role] ?? role}
        status={status}
        initial={{ name: user.name ?? "", timezone: prefs?.timezone ?? "Asia/Kolkata", ...fields }}
        locations={locations}
        departments={departments}
        timezones={TIMEZONES}
      />
      <section className={`${card} rounded-2xl p-5`}>
        <h2 className="text-[16px] font-bold">{t("settings.profile.appearanceTitle")}</h2>
        <p className="mt-1 text-[13px] text-text2">{t("settings.profile.appearanceBody")} <Link href="/settings/appearance" className="font-semibold text-brand-text">{t("settings.profile.appearanceLink")}</Link>.</p>
      </section>
      <section className={`${card} rounded-2xl p-5`}>
        <h2 className="text-[16px] font-bold">{t("settings.profile.password")}</h2>
        <p className="mt-1 text-[13px] text-text2">{hasPassword ? t("settings.profile.hasPassword") : t("settings.profile.noPassword")} {t("settings.profile.passwordCode")}</p>
        <ProfilePassword email={user.email} hasPassword={hasPassword} />
      </section>
      <section className={`${card} rounded-2xl p-5`}>
        <h2 className="text-[16px] font-bold">{t("settings.profile.deleteTitle")}</h2>
        <p className="mt-1 text-[13px] text-text2">{t("settings.profile.deleteBody")} <Link href="/delete-account" className="font-semibold text-brand-text">{t("settings.profile.whatHappens")}</Link></p>
        <DeleteAccount email={user.email} />
      </section>
    </div>
  );
}
