"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteIpRule, toggleIpRule } from "../org-actions";

export function IpRuleRow({ rule }: { rule: { id: string; kind: string; cidr: string; label: string | null; enabled: boolean; location: string | null } }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) => start(async () => { const r = await fn(); if (!r.ok) setError(r.error ?? "Failed"); else router.refresh(); });
  return (
    <li className={`flex flex-wrap items-center gap-3 border-t border-border py-2.5 text-[14px] ${rule.enabled ? "" : "opacity-60"}`}>
      <span className={`rounded px-1.5 text-[12px] font-bold ${rule.kind === "allow" ? "bg-success/15 text-success" : "bg-danger/15 text-danger"}`}>{rule.kind === "allow" ? "Allow" : "Block"}</span>
      <span className="font-mono">{rule.cidr}</span>
      {rule.label && <span className="text-text2">{rule.label}</span>}
      <span className="text-[12px] text-muted">{rule.location ? `People at ${rule.location}` : "Everyone"}</span>
      <label className="ml-auto flex items-center gap-1.5 text-[13px]"><input type="checkbox" checked={rule.enabled} disabled={pending} onChange={(e) => run(() => toggleIpRule(rule.id, e.target.checked))} className="h-4 w-4 accent-[var(--c-brand)]" />On</label>
      <button type="button" disabled={pending} onClick={() => { if (confirm(`Remove ${rule.cidr}?`)) run(() => deleteIpRule(rule.id)); }} className="text-[13px] font-semibold text-danger">Remove</button>
      {error && <span className="w-full text-[12px] text-danger">{error}</span>}
    </li>
  );
}
