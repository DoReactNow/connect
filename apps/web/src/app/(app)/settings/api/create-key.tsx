"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { btn, field } from "@/components/ui";
import { createKey } from "../integration-actions";

const SCOPE_HELP: Record<string, string> = {
  "messages:write": "Post messages into public channels",
  "channels:read": "List public channels",
  "tasks:read": "List tasks",
  "tasks:write": "Create tasks",
  "leads:read": "List leads (Leads must be on)",
  "leads:write": "Create leads (Leads must be on)",
  "sales:write": "Send sales from your CRM, to match them to leads (Leads must be on)",
  "users:read": "List people and their emails",
};

/** Create an API key. The key is shown here once; Connect keeps only a hash. */
export function CreateKey({ scopes }: { scopes: readonly string[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [made, setMade] = useState<{ key: string; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (made)
    return (
      <div className="flex flex-col gap-2 rounded-md border border-warning bg-warn-tint p-4">
        <p className="text-[14px] font-bold">Copy the key for “{made.name}” now — it won’t be shown again.</p>
        <code className="rounded bg-surface px-2 py-1.5 font-mono text-[13px] break-all">{made.key}</code>
        <div className="flex gap-2">
          <button type="button" className={`${btn.primary} h-9 px-3 text-[13px]`} onClick={async () => { await navigator.clipboard.writeText(made.key); setCopied(true); }}>{copied ? "Copied" : "Copy key"}</button>
          <button type="button" className={`${btn.secondary} h-9 px-3 text-[13px]`} onClick={() => { setMade(null); setCopied(false); }}>Done</button>
        </div>
      </div>
    );

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const formEl = e.currentTarget;
        start(async () => {
          const r = await createKey(fd);
          if (r.ok) { setMade({ key: r.key, name: r.name }); setError(null); formEl.reset(); router.refresh(); }
          else setError(r.error);
        });
      }}
    >
      <label className="text-[13px] font-semibold" htmlFor="key-name">Name</label>
      <input id="key-name" name="name" required maxLength={60} placeholder="ci-deploy-bot" className={`${field} h-9 text-[14px]`} />
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1 text-[13px] font-semibold">Scopes — what the key may do</legend>
        {scopes.map((s) => (
          <label key={s} className="flex items-center gap-2 text-[14px]">
            <input type="checkbox" name="scopes" value={s} className="h-4 w-4 accent-[var(--c-brand)]" />
            <code className="rounded bg-well px-1.5 font-mono text-[12px]">{s}</code>
            <span className="text-text2">{SCOPE_HELP[s]}</span>
          </label>
        ))}
      </fieldset>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={`${btn.primary} h-10 px-4 text-sm`}>{pending ? "Creating…" : "Create key"}</button>
        {error && <p role="status" className="text-[13px] text-danger">{error}</p>}
      </div>
    </form>
  );
}
