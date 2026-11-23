import Link from "next/link";
import { getDb, isFeatureOn } from "@connect/db";
import { requireOrg } from "@/lib/session";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const { org } = await requireOrg();
  const leads = await isFeatureOn(getDb(), org.id, "leads");
  const tab = "rounded-md px-3 py-1.5 text-[14px] font-semibold text-text2 hover:bg-hover hover:text-text";
  return (
    <div className="flex flex-col gap-4">
      <nav aria-label="Settings" className="flex flex-wrap gap-1">
        <Link href="/settings" className={tab}>General</Link>
        {leads && <Link href="/settings/leads" className={tab}>Leads</Link>}
        {leads && <Link href="/settings/lead-sources" className={tab}>Lead sources</Link>}
      </nav>
      {children}
    </div>
  );
}
