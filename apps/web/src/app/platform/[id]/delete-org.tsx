"use client";

import { useState, useTransition } from "react";
import { deleteOrgAction } from "./actions";

/** Platform → company → Delete organisation (type the short name to confirm). */
export function DeleteOrg({ orgId, slug, name, members }: { orgId: string; slug: string; name: string; members: number }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!open)
    return <button type="button" onClick={() => setOpen(true)} className="h-9 rounded-[10px] px-3 text-[13px] font-semibold text-danger shadow-[inset_0_0_0_1px_var(--c-danger)] hover:bg-danger-tint">Delete organisation…</button>;
  return (
    <form
      className="flex flex-col gap-2 rounded-xl border border-danger p-3"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const r = await deleteOrgAction(orgId, typed);
          if (r && !r.ok) setError(r.error);
        });
      }}
    >
      <p className="text-[13px]">
        This permanently deletes <strong>{name}</strong> and everything in it — channels, messages, tasks, leads and settings — for its {members} {members === 1 ? "member" : "members"}. Their accounts stay. <strong>This can’t be undone.</strong>
      </p>
      <label className="text-[13px]">Type <strong className="font-mono">{slug}</strong> to confirm
        <input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} className="mt-1 block h-9 w-[240px] rounded-[10px] border border-border bg-well px-3 font-mono text-[13px] outline-none focus:border-danger" />
      </label>
      {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
      <div className="flex gap-2">
        <button disabled={pending || typed.trim() !== slug} className="h-9 rounded-[10px] bg-danger px-3 text-[13px] font-semibold text-white disabled:opacity-50">{pending ? "Deleting…" : "Delete for good"}</button>
        <button type="button" onClick={() => { setOpen(false); setTyped(""); }} className="h-9 rounded-[10px] px-3 text-[13px] font-semibold hover:bg-hover">Cancel</button>
      </div>
    </form>
  );
}
