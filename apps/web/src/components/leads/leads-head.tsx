import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { schema, withOrg } from "@connect/db";
import { getLeadSettings, isOnShift } from "@connect/db/leads";
import { assignableMembers } from "@/lib/leads";
import { AvailabilityToggle } from "./lead-controls";

/** Site badge colours (design: Junkyard Gold amber, Tagore Fusion green, Used Engine Transmission blue) from tokens. */
export function siteTone(short?: string | null) {
  const s = (short ?? "").toUpperCase();
  return s === "JG" ? "bg-warning" : s === "TF" ? "bg-success" : s === "UE" || s === "UET" ? "bg-info" : "bg-brand";
}

export function SiteBadge({ short, name, size = 28 }: { short?: string | null; name?: string | null; size?: number }) {
  return (
    <span role="img" aria-label={name ?? short ?? "Site"} className={`inline-flex flex-none items-center justify-center font-extrabold text-white ${siteTone(short)}`}
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.28), fontSize: Math.round(size * 0.38) }}>
      {(short ?? "?").slice(0, 2).toUpperCase()}
    </span>
  );
}

/** "Night shift · 5 on shift" (board LeadsInbox header) + my own On shift / Away switch. */
export async function LeadsShift({ orgId, userId }: { orgId: string; userId: string }) {
  const { settings, status, people } = await withOrg(orgId, async (tx) => ({
    settings: await getLeadSettings(tx, orgId),
    status: (await tx.query.memberStatus.findFirst({ where: and(eq(schema.memberStatus.organizationId, orgId), eq(schema.memberStatus.userId, userId)) }))?.status,
    people: await assignableMembers(tx, orgId),
  }));
  const on = isOnShift(settings);
  const startH = Number(settings.shiftStart.slice(0, 2));
  const night = startH >= 18 || startH < 4; // e.g. 20:00–06:00 IST for US leads
  const available = people.filter((p) => p.status !== "away").length;
  return (
    <>
      <span className="tnum text-[12px] text-text2" title={`Shift ${settings.shiftStart}–${settings.shiftEnd} IST`}>
        {on ? `${night ? "Night shift" : "Shift"} · ${available} on shift` : `Off shift · starts ${settings.shiftStart} IST`}
      </span>
      <AvailabilityToggle status={status === "away" ? "away" : "available"} onShift={on} />
    </>
  );
}

export function LeadsTabs({ active, canManage }: { active: "inbox" | "dashboard"; canManage: boolean }) {
  const tab = (on: boolean) => `inline-flex h-8 items-center rounded-[10px] px-3 text-[13px] font-semibold ${on ? "bg-tint text-brand-text" : "text-text2 hover:bg-hover hover:text-text"}`;
  if (!canManage) return null;
  return (
    <nav aria-label="Leads views" className="flex gap-1">
      <Link href="/leads" className={tab(active === "inbox")}>Inbox</Link>
      <Link href="/leads/dashboard" className={tab(active === "dashboard")}>Dashboard</Link>
    </nav>
  );
}
