"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { markLeadSeenAction } from "@/app/(app)/leads/actions";

/**
 * Marks the open lead as seen, then refreshes so the Leads number on the left goes down. Again for each new text
 * (`newest`), but only once somebody is at this window: a lead left open on an empty desk stays unread.
 */
export function LeadSeen({ leadId, newest }: { leadId: string; newest: string | null }) {
  const router = useRouter();
  useEffect(() => {
    let live = true;
    let done = false;
    const mark = () => {
      if (done || document.visibilityState !== "visible" || !document.hasFocus()) return;
      done = true;
      void markLeadSeenAction(leadId).then(() => live && router.refresh()).catch(() => { done = false; });
    };
    mark();
    window.addEventListener("focus", mark);
    document.addEventListener("visibilitychange", mark);
    return () => {
      live = false;
      window.removeEventListener("focus", mark);
      document.removeEventListener("visibilitychange", mark);
    };
  }, [leadId, newest, router]);
  return null;
}
