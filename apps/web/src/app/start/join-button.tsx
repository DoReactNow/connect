"use client";

import { useState, useTransition } from "react";
import { btn } from "@/components/ui";
import { joinCompanyAction, openOrgAction } from "./actions";

export function JoinButton({ label }: { label: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button type="button" disabled={pending} onClick={() => start(async () => { const r = await joinCompanyAction(); if (r && !r.ok) setError(r.error); })} className={`${btn.primary} mt-4 h-11 w-full text-sm`}>
        {pending ? "Joining…" : label}
      </button>
      {error && <p role="alert" className="mt-2 text-[13px] text-danger">{error}</p>}
    </>
  );
}

export function OpenOrgButton({ orgId, label }: { orgId: string; label: string }) {
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} onClick={() => start(() => openOrgAction(orgId))} className={`${btn.primary} mt-4 h-11 w-full text-sm`}>
      {pending ? "Opening…" : label}
    </button>
  );
}
