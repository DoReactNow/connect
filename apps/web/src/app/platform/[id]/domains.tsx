"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addOrgDomainAction, removeOrgDomainAction } from "./actions";

/** Platform → company → Company email domains (add / remove). */
export function OrgDomains({ orgId, domains }: { orgId: string; domains: string[] }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const run = (p: Promise<{ ok: true; message: string } | { ok: false; error: string }>) =>
    start(async () => {
      const r = await p;
      setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
      if (r.ok) { setValue(""); router.refresh(); }
    });
  return (
    <div>
      <ul className="flex flex-wrap gap-1.5">
        {domains.map((d) => (
          <li key={d} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-tint pr-1 pl-3 text-[13px] font-semibold text-brand-text">
            @{d}
            <button type="button" disabled={pending} onClick={() => confirm(`Remove @${d}? People already in stay.`) && run(removeOrgDomainAction(orgId, d))} aria-label={`Remove ${d}`} className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-surface">×</button>
          </li>
        ))}
        {!domains.length && <li className="text-[13px] text-text2">None — people join only by invite.</li>}
      </ul>
      <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); run(addOrgDomainAction(orgId, value)); }}>
        <label htmlFor="dom" className="sr-only">Domain</label>
        <input id="dom" value={value} onChange={(e) => setValue(e.target.value)} placeholder="tagoreautoparts.com" className="h-9 w-[240px] rounded-[10px] border border-border bg-well px-3 text-[13px] outline-none focus:border-brand" />
        <button disabled={pending || !value.trim()} className="h-9 rounded-[10px] bg-brand px-3 text-[13px] font-semibold text-on-brand disabled:opacity-60">Add domain</button>
      </form>
      {msg && <p role="status" className={`mt-2 text-[13px] ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p>}
    </div>
  );
}
