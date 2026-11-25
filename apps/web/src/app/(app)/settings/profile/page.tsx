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
      <h2 className="text-[16px] font-bold">Appearance and time zone</h2>
      <p className="mt-1 text-[13px] text-text2">Theme, clock and your time zone ({TIMEZONES.find((t) => t.id === tz)?.label ?? tz}) are in <Link href="/settings/appearance" className="font-semibold text-brand-text">Appearance</Link>.</p>
    </section>
    <section className={`${card} p-5`}>
      <h2 className="text-[16px] font-bold">Password</h2>
      <p className="mt-1 text-[13px] text-text2">{hasPassword ? "You can sign in with your email and password, or with a code." : "Set a password so you don’t need a code every time you sign in."} We’ll email you a code to confirm it’s you.</p>
      <ProfilePassword email={user.email} hasPassword={hasPassword} />
    </section>
    <section className={`${card} p-5`}>
      <h2 className="text-[16px] font-bold">Job title</h2>
      <p className="mt-1 text-[13px] text-text2">Shown next to your name in Members and on leads.</p>
      <ActionForm action={savePersonal} submitLabel="Save" className="mt-4 flex flex-col gap-3">
        <input type="hidden" name="timezone" value={tz} />
        <label htmlFor="title" className="text-[13px] font-semibold">Job title <span className="font-normal text-muted">(optional)</span></label>
        <input id="title" name="title" defaultValue={prof?.title ?? ""} placeholder="e.g. Sales executive" className={`${field} h-10 text-sm`} />
      </ActionForm>
    </section>
    <section className={`${card} p-5`}>
      <h2 className="text-[16px] font-bold">Delete my account</h2>
      <p className="mt-1 text-[13px] text-text2">Removes your personal data from Connect. <Link href="/delete-account" className="font-semibold text-brand-text">What happens</Link></p>
      <DeleteAccount email={user.email} />
    </section>
    </div>
  );
}
