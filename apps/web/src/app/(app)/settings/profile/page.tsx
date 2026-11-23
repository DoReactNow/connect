import { ROLE_LABELS } from "@connect/db";
import { ActionForm } from "@/components/action-form";
import { card, field } from "@/components/ui";
import { requireOrg } from "@/lib/session";
import { saveProfile } from "../../../profile-actions";

export default async function ProfilePage() {
  const { user, org, role } = await requireOrg();
  return (
    <section className={`${card} max-w-xl p-5`}>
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
  );
}
