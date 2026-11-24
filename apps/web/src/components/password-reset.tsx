"use client";

import { useState } from "react";
import { btn, field } from "@/components/ui";
import { authClient } from "@/lib/auth-client";

/**
 * Forgot / set password: we email a 6-digit code, then the person picks a new password.
 * Works for people who never had a password too (it creates one).
 */
export function PasswordResetForm({ initialEmail = "", lockEmail = false, onDone }: { initialEmail?: string; lockEmail?: boolean; onDone: (email: string, password: string) => void | Promise<void> }) {
  const [email, setEmail] = useState(initialEmail);
  const [step, setStep] = useState<"email" | "code">("email");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const clean = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return setError("Enter a valid work email.");
    setBusy(true);
    const { error } = await authClient.emailOtp.requestPasswordReset({ email: clean });
    setBusy(false);
    if (error) return setError(error.status === 429 ? "Too many attempts. Wait a minute and try again." : (error.message ?? "Could not send the code."));
    setEmail(clean);
    setStep("code");
  }

  async function reset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^\d{6}$/.test(code.trim())) return setError("Enter the 6-digit code from the email.");
    if (password.length < 8) return setError("Use at least 8 characters.");
    if (password !== confirm) return setError("The two passwords don't match.");
    setBusy(true);
    const { error } = await authClient.emailOtp.resetPassword({ email, otp: code.trim(), password });
    if (error) {
      setBusy(false);
      return setError(error.status === 429 ? "Too many attempts. Wait a minute and try again." : (error.message ?? "That code didn't work."));
    }
    await onDone(email, password);
    setBusy(false);
  }

  return step === "email" ? (
    <form onSubmit={send} noValidate className="flex flex-col gap-1.5">
      <label htmlFor="reset-email" className="text-[13px] font-semibold">Work email</label>
      <input id="reset-email" type="email" autoComplete="email" value={email} readOnly={lockEmail} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" className={`${field} h-10 text-sm ${lockEmail ? "bg-well" : ""}`} />
      {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
      <button type="submit" disabled={busy} className={`${btn.primary} mt-2 h-11 w-full text-sm`}>{busy ? "Sending…" : "Email me a code"}</button>
    </form>
  ) : (
    <form onSubmit={reset} noValidate className="flex flex-col gap-1.5">
      <p className="text-[13px] text-text2">We sent a 6-digit code to <strong>{email}</strong>.</p>
      <label htmlFor="reset-code" className="mt-2 text-[13px] font-semibold">Code</label>
      <input id="reset-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className={`${field} h-10 text-sm tracking-[4px]`} />
      <label htmlFor="new-password" className="mt-2 text-[13px] font-semibold">New password</label>
      <input id="new-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" className={`${field} h-10 text-sm`} />
      <label htmlFor="confirm-password" className="mt-2 text-[13px] font-semibold">Type it again</label>
      <input id="confirm-password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={`${field} h-10 text-sm`} />
      {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
      <button type="submit" disabled={busy} className={`${btn.primary} mt-2 h-11 w-full text-sm`}>{busy ? "Saving…" : "Save password"}</button>
      <button type="button" onClick={() => { setStep("email"); setCode(""); setError(null); }} className="mt-1 text-[13px] font-semibold text-brand-text">Send a new code</button>
    </form>
  );
}
