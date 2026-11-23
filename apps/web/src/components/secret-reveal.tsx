"use client";

import { useState } from "react";

export function SecretReveal({ reveal }: { reveal: () => Promise<{ ok: true; secret: string } | { ok: false; error: string }> }) {
  const [secret, setSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <code className="rounded bg-well px-2 py-1 font-mono text-[12px] break-all">{secret ?? "••••••••••••••••••••••••"}</code>
      {!secret ? (
        <button type="button" className="text-[13px] font-semibold text-brand-text" onClick={async () => { const r = await reveal(); if (r.ok) setSecret(r.secret); }}>Show</button>
      ) : (
        <button type="button" className="text-[13px] font-semibold text-brand-text" onClick={async () => { await navigator.clipboard.writeText(secret); setCopied(true); }}>{copied ? "Copied" : "Copy"}</button>
      )}
    </span>
  );
}
