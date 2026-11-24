"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { btn, field } from "@/components/ui";
import { authClient } from "@/lib/auth-client";

const RESEND_AFTER = 45;

export function VerifyForm({ email, next = "/" }: { email: string; next?: string }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [wait, setWait] = useState(RESEND_AFTER);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^\d{6}$/.test(code)) return setError("Enter the 6-digit code from the email.");
    setBusy(true);
    const { data, error } = await authClient.signIn.emailOtp({ email, otp: code });
    if (error) {
      setBusy(false);
      return setError(error.message?.toLowerCase().includes("expired") ? "That code has expired. Send a new one." : "That code is not right. Check the email and try again.");
    }
    if (data && "twoFactorRedirect" in data) return router.replace(`/sign-in/two-factor?next=${encodeURIComponent(next)}`); // two-step sign-in
    router.replace(next);
    router.refresh();
  }

  async function resend() {
    setError(null);
    const { error } = await authClient.emailOtp.sendVerificationOtp({ email, type: "sign-in" });
    if (error) return setError(error.status === 429 ? "Too many attempts. Wait a minute." : "Could not resend the code.");
    setInfo("A new code is on its way.");
    setWait(RESEND_AFTER);
  }

  const mm = Math.floor(wait / 60);
  const ss = String(wait % 60).padStart(2, "0");

  return (
    <>
      <Link href="/sign-in" className={`${btn.ghost} -ml-2 h-8 px-2 text-[13px] text-text2`}>← Back</Link>
      <h1 className="mt-5 mb-1.5 text-[24px] leading-[30px] font-bold">Check your email</h1>
      <p className="text-[13px] leading-[19px] text-text2">
        We sent a 6-digit code to <strong className="font-semibold text-text">{email}</strong>. It expires in 10 minutes.
      </p>

      <form onSubmit={verify} className="mt-6" noValidate>
        <label htmlFor="code" className="mb-1.5 block text-[13px] font-semibold">Verification code</label>
        <input
          id="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          placeholder="000000"
          className={`${field} h-12 text-center font-mono text-[22px] tracking-[0.5em]`}
          aria-invalid={Boolean(error)}
        />
        {error && <p role="alert" className="mt-2 text-[13px] text-danger">{error}</p>}
        {info && !error && <p role="status" className="mt-2 text-[13px] text-success">{info}</p>}
        <button type="submit" disabled={busy} className={`${btn.primary} mt-3 h-11 w-full text-sm`}>
          {busy ? "Verifying…" : "Verify"}
        </button>
      </form>

      <p className="mt-4 text-center text-[13px] text-text2">
        Didn’t get it?{" "}
        {wait > 0 ? (
          <span className="tnum">Resend in {mm}:{ss}</span>
        ) : (
          <button type="button" onClick={resend} className="font-semibold text-brand-text hover:underline">Resend code</button>
        )}{" "}
        · <Link href="/sign-in" className="font-semibold text-brand-text hover:underline">Use a different email</Link>
      </p>
    </>
  );
}
