"use client";

import { useRouter } from "next/navigation";

/** Lead dashboard → "All websites" dropdown (board LeadsDashboard). Changes the ?source= filter. */
export function SiteSelect({ range, value, sources }: { range: string; value?: string; sources: { id: string; name: string }[] }) {
  const router = useRouter();
  return (
    <>
      <label htmlFor="dash-site" className="sr-only">Website</label>
      <select
        id="dash-site"
        value={value ?? ""}
        onChange={(e) => router.push(`/leads/dashboard?range=${range}${e.target.value ? `&source=${e.target.value}` : ""}`)}
        className="h-9 w-[180px] rounded-[10px] border border-border2 bg-surface px-2.5 text-[13px] font-semibold"
      >
        <option value="">All websites</option>
        {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
    </>
  );
}
