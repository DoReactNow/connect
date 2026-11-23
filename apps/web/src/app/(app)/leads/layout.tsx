import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { schema, withOrg } from "@connect/db";
import { isOnShift, getLeadSettings } from "@connect/db/leads";
import { AvailabilityToggle } from "@/components/leads/lead-controls";
import { LiveRefresh } from "@/components/leads/live-refresh";
import { requireLeads } from "@/lib/leads";

export default async function LeadsLayout({ children }: { children: React.ReactNode }) {
  const { org, user, canManage } = await requireLeads();
  const { settings, status } = await withOrg(org.id, async (tx) => ({
    settings: await getLeadSettings(tx, org.id),
    status: (await tx.query.memberStatus.findFirst({ where: and(eq(schema.memberStatus.organizationId, org.id), eq(schema.memberStatus.userId, user.id)) }))?.status,
  }));
  const tab = "rounded-md px-3 py-1.5 text-[14px] font-semibold text-text2 hover:bg-hover hover:text-text";
  return (
    <div className="flex flex-col gap-4">
      <LiveRefresh />
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-2 text-[22px] leading-7 font-bold">Leads</h1>
        <Link href="/leads" className={tab}>Inbox</Link>
        {canManage && <Link href="/leads/dashboard" className={tab}>Dashboard</Link>}
        <span className="ml-auto text-[13px] text-text2">
          Shift {settings.shiftStart}–{settings.shiftEnd} IST
        </span>
        <AvailabilityToggle status={status === "away" ? "away" : "available"} onShift={isOnShift(settings)} />
      </div>
      {children}
    </div>
  );
}
