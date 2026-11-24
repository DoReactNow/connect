import Link from "next/link";
import { getDb, isAdminRole, isFeatureOn } from "@connect/db";
import { requireOrg } from "@/lib/session";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const { org, role } = await requireOrg();
  const admin = isAdminRole(role);
  const leads = admin && (await isFeatureOn(getDb(), org.id, "leads"));
  const tab = "rounded-md px-3 py-1.5 text-[14px] font-semibold text-text2 hover:bg-hover hover:text-text";
  return (
    <div className="flex flex-col gap-4">
      <nav aria-label="Settings" className="flex flex-wrap gap-1">
        <Link href="/settings/profile" className={tab}>My profile</Link>
        <Link href="/settings/notifications" className={tab}>Notifications</Link>
        <Link href="/settings/security" className={tab}>Security</Link>
        {admin && <Link href="/settings" className={tab}>General</Link>}
        {admin && <Link href="/settings/members" className={tab}>Members</Link>}
        {admin && <Link href="/settings/roles" className={tab}>Roles</Link>}
        {admin && <Link href="/settings/audit" className={tab}>Audit log</Link>}
        {admin && <Link href="/settings/chat" className={tab}>Chat</Link>}
        {admin && <Link href="/settings/teams" className={tab}>Teams &amp; locations</Link>}
        {admin && <Link href="/settings/tasks" className={tab}>Tasks</Link>}
        {admin && <Link href="/settings/access" className={tab}>Access (IP)</Link>}
        {leads && <Link href="/settings/leads" className={tab}>Leads</Link>}
        {leads && <Link href="/settings/lead-sources" className={tab}>Lead sources</Link>}
        {admin && <Link href="/settings/integrations" className={tab}>Apps &amp; integrations</Link>}
        {admin && <Link href="/settings/api" className={tab}>API &amp; webhooks</Link>}
        {admin && <Link href="/settings/billing" className={tab}>Plan &amp; billing</Link>}
      </nav>
      {children}
    </div>
  );
}
