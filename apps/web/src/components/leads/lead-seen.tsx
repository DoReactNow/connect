"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { markLeadSeenAction } from "@/app/(app)/leads/actions";

/** Marks the open lead as seen, then refreshes so the Leads number on the left goes down. */
export function LeadSeen({ leadId }: { leadId: string }) {
  const router = useRouter();
  useEffect(() => {
    let live = true;
    void markLeadSeenAction(leadId).then(() => live && router.refresh()).catch(() => {});
    return () => { live = false; };
  }, [leadId, router]);
  return null;
}
