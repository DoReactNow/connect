"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { btn, field } from "@/components/ui";
import { authClient } from "@/lib/auth-client";

export function TwoFactorForm({ next }: { next: string }) {
  const router = useRouter();
  const [backup, setBackup] = useState(false);
  const [code, setCode] = useState("");
  const [trust, setTrust] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const c = code.trim();
    if (!backup && !/^\d{6}$/.test(c)) return setError("Enter the 6-digit code from your authenticator app.");
    if (backup && c.length < 6) return setError("Enter one of your backup codes.");
    setBusy(true);
    const { error } = backup ? await authClient.twoFactor.verifyBackupCode({ code: c, trustDevice: trust }) : await authClient.twoFactor.verifyTotp({ code: c, trustDevice: trust });
    setBusy(false);
    if (error) {
      if (error.status === 401 || /expired|invalid two factor cookie/i.test(error.message ?? "")) return setError("This sign-in timed out. Go back and sign in again.");
      return setError(error.status === 429 ? "Too many tries — wait a few seconds." : backup ? "That backup code didn’t work (each works once)." : "That code isn’t right. Check the time on your phone and try the newest code.");
    }
    router.replace(next);
    router.refresh();
  }

  return (
    <>
      <Link href="/sign-in" className={`${btn.ghost} -ml-2 h-8 px-2 text-[13px] text-text2`}>← Back</Link>
      <h1 className="mt-5 mb-1.5 text-[24px] leading-[30px] font-bold">Two-step sign-in</h1>
      <p className="text-[13px] leading-[19px] text-text2">
        {backup ? "Enter one of the backup codes you saved when you set up two-step sign-in." : "Open your authenticator app and enter the 6-digit code for Connect."}
      </p>
      <form onSubmit={submit} className="mt-6" noValidate>
        <label htmlFor="code" className="mb-1.5 block text-[13px] font-semibold">{backup ? "Backup code" : "Code"}</label>
        <input
          id="code"
          autoFocus
          inputMode={backup ? "text" : "numeric"}
          autoComplete="one-time-code"
          maxLength={backup ? 20 : 6}
          value={code}
          onChange={(e) => setCode(backup ? e.target.value : e.target.value.replace(/\D/g, ""))}
          className={`${field} h-12 text-center font-mono text-xl tracking-[0.3em]`}
          aria-invalid={Boolean(error)}
        />
        <label className="mt-3 flex items-center gap-2 text-[13px] text-text2">
          <input type="checkbox" checked={trust} onChange={(e) => setTrust(e.target.checked)} /> Don’t ask again on this device for 30 days
        </label>
        {error && <p role="alert" className="mt-2 text-[13px] text-danger">{error}</p>}
        <button type="submit" disabled={busy} className={`${btn.primary} mt-4 h-11 w-full text-sm`}>{busy ? "Checking…" : "Sign in"}</button>
      </form>
      <button type="button" onClick={() => { setBackup((b) => !b); setCode(""); setError(null); }} className={`${btn.ghost} mt-2 h-10 w-full text-[13px]`}>
        {backup ? "Use my authenticator app" : "Lost your phone? Use a backup code"}
      </button>
      <p className="mt-3 text-[12px] text-muted">No backup codes either? Ask an admin to reset your two-step sign-in in Settings → Members.</p>
    </>
  );
}
