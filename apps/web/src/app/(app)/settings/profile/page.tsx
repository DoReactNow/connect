import { and, eq } from "drizzle-orm";
import { getDb, ROLE_LABELS, schema, withOrg } from "@connect/db";
import { TIMEZONES } from "@connect/shared";
import { ActionForm } from "@/components/action-form";
import { card, field } from "@/components/ui";
import { ProfilePassword } from "@/components/profile-password";
import { ThemeControl } from "@/components/theme-control";
import { requireOrg } from "@/lib/session";
import { saveProfile } from "../../../profile-actions";
import { savePersonal } from "../org-actions";

export default async function ProfilePage() {
  const { user, org, role } = await requireOrg();
  const prefs = await getDb().query.userPrefs.findFirst({ where: eq(schema.userPrefs.userId, user.id) });
  const prof = await withOrg(org.id, (tx) => tx.query.memberProfiles.findFirst({ where: and(eq(schema.memberProfiles.organizationId, org.id), eq(schema.memberProfiles.userId, user.id)) }));
  const tz = prefs?.timezone ?? "Asia/Kolkata";
  const hasPassword = Boolean(await getDb().query.accounts.findFirst({ where: and(eq(schema.accounts.userId, user.id), eq(schema.accounts.providerId, "credential")), columns: { id: true } }));
  return (
    <div className="flex max-w-xl flex-col gap-4">
    <section className={`${card} p-5`}>
      <h1 className="text-[20px] font-bold">My profile</h1>
      <p className="mt-1 text-[13px] text-text2">Your name appears on leads, notes and assignments — in Connect and on the websites’ dashboards.</p>
      <ActionForm action={saveProfile} submitLabel="Save profile" className="mt-5 flex flex-col gap-3">
        <label htmlFor="name" className="text-[13px] font-semibold">Full name</label>
        <input id="name" name="name" defaultValue={user.name} autoComplete="name" className={`${field} h-10 text-sm`} />
        <dl className="mt-2 grid gap-2 text-[14px]">
          <div><dt className="text-[12px] font-semibold text-muted">Email</dt><dd>{user.email}</dd></div>
          <div><dt className="text-[12px] font-semibold text-muted">Role in {org.name}</dt><dd>{ROLE_LABELS[role] ?? role} <span className="text-[12px] text-muted">(changed by an admin)</span></dd></div>
        </dl>
      </ActionForm>
    </section>
    <section className={`${card} p-5`}>
      <h2 className="text-[16px] font-bold">Appearance</h2>
      <p className="mt-1 mb-3 text-[13px] text-text2">Light, Dark, or System (follows your computer or phone). Saved to your account, so the phone app uses it too.</p>
      <ThemeControl size="md" />
    </section>
    <section className={`${card} p-5`}>
      <h2 className="text-[16px] font-bold">Password</h2>
      <p className="mt-1 text-[13px] text-text2">{hasPassword ? "You can sign in with your email and password, or with a code." : "Set a password so you don’t need a code every time you sign in."} We’ll email you a code to confirm it’s you.</p>
      <ProfilePassword email={user.email} hasPassword={hasPassword} />
    </section>
    <section className={`${card} p-5`}>
      <h2 className="text-[16px] font-bold">Time zone and job title</h2>
      <p className="mt-1 text-[13px] text-text2">Task due dates, the calendar and reminders use your time zone. Working the US shift from India? Pick the US zone you work in — or keep IST.</p>
      <ActionForm action={savePersonal} submitLabel="Save" className="mt-4 flex flex-col gap-3">
        <label htmlFor="timezone" className="text-[13px] font-semibold">Time zone</label>
        <select id="timezone" name="timezone" defaultValue={tz} className={`${field} h-10 text-sm`}>
          {TIMEZONES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
        </select>
        <label htmlFor="title" className="text-[13px] font-semibold">Job title <span className="font-normal text-muted">(optional)</span></label>
        <input id="title" name="title" defaultValue={prof?.title ?? ""} placeholder="e.g. Sales executive" className={`${field} h-10 text-sm`} />
      </ActionForm>
    </section>
    </div>
  );
}
