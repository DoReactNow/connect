"use client";

import { useRouter } from "next/navigation";

/** Manager dashboard → "All projects" picker (keeps the period and view in the link). */
export function ProjectFilter({ projects, value, hrefBase }: { projects: { id: string; name: string }[]; value: string; hrefBase: string }) {
  const router = useRouter();
  return (
    <label className="relative">
      <span className="sr-only">Project</span>
      <select
        value={value}
        onChange={(e) => router.push(e.target.value ? `${hrefBase}${hrefBase.includes("?") ? "&" : "?"}project=${e.target.value}` : hrefBase)}
        className="h-9 w-[180px] rounded-[10px] border border-border2 bg-surface px-2.5 text-[13px] font-semibold text-text outline-none focus:border-brand"
      >
        <option value="">All projects</option>
        {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    </label>
  );
}
