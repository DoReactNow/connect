import { LiveRefresh } from "@/components/leads/live-refresh";
import { requireLeads } from "@/lib/leads";

/** Leads: the inbox draws its own cards (design board "Leads inbox"); the dashboard has its own header. */
export default async function LeadsLayout({ children }: { children: React.ReactNode }) {
  await requireLeads();
  return (
    <>
      <LiveRefresh />
      {children}
    </>
  );
}
