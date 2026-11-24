"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Logo } from "@/components/logo";
import { btn, field } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { safeNext } from "@/lib/next-path";

export function SignInForm({ providers }: { providers: { google: boolean; microsoft: boolean } }) {
  const router = useRouter();
  const sp = useSearchParams();
  const next = safeNext(sp.get("next")); // e.g. back to an invite link
  const fromInvite = next.startsWith("/invite/") || next.startsWith("/join/"); // emailed invite or the org invite link
  const creating = next === "/create-organisation";
  const [email, setEmail] = useState(sp.get("email") ?? "");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function withPassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const clean = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return setError("Enter a valid work email.");
    if (!password) return sendCode();
    setBusy(true);
    const { data, error } = await authClient.signIn.email({ email: clean, password });
    setBusy(false);
    if (error) return setError(error.status === 429 ? "Too many attempts. Wait a minute and try again." : "Wrong email or password. No password yet? Use “Forgot password” to set one, or sign in with a code.");
    if (data && "twoFactorRedirect" in data) return router.push(`/sign-in/two-factor?next=${encodeURIComponent(next)}`); // two-step sign-in
    router.push(next);
    router.refresh();
  }

  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    const clean = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return setError("Enter a valid work email.");
    setBusy(true);
    const { error } = await authClient.emailOtp.sendVerificationOtp({ email: clean, type: "sign-in" });
    setBusy(false);
    if (error) return setError(error.status === 429 ? "Too many attempts. Wait a minute and try again." : (error.message ?? "Could not send the code."));
    router.push(`/sign-in/verify?email=${encodeURIComponent(clean)}${next !== "/" ? `&next=${encodeURIComponent(next)}` : ""}`);
  }

  async function social(provider: "google" | "microsoft") {
    setError(null);
    const { error } = await authClient.signIn.social({ provider, callbackURL: "/" });
    if (error) setError(error.message ?? "Sign-in failed.");
  }

  const anySocial = providers.google || providers.microsoft;

  return (
    <>
      <Logo size={36} />
      <h1 className="mt-7 mb-1.5 text-[24px] leading-[30px] font-bold">Sign in to Connect</h1>
      <p className="text-[13px] leading-[19px] text-text2">
        {creating ? "Enter your work email. We’ll send a code, then you can set up your organisation." : "Chat and tasks for your whole team."}
      </p>

      {anySocial && (
        <>
          <div className="mt-6 flex flex-col gap-2.5">
            {providers.google && (
              <button type="button" onClick={() => social("google")} className={`${btn.secondary} h-11 w-full gap-2.5 text-sm`}>
                <span aria-hidden className="inline-block h-[18px] w-[18px] rounded-full" style={{ background: "conic-gradient(#EA4335 0 25%, #FBBC05 0 50%, #34A853 0 75%, #4285F4 0)" }} />
                Continue with Google
              </button>
            )}
            {providers.microsoft && (
              <button type="button" onClick={() => social("microsoft")} className={`${btn.secondary} h-11 w-full gap-2.5 text-sm`}>
                <span aria-hidden className="grid grid-cols-[8px_8px] gap-0.5">
                  <span className="h-2 w-2 bg-[#F25022]" /><span className="h-2 w-2 bg-[#7FBA00]" />
                  <span className="h-2 w-2 bg-[#00A4EF]" /><span className="h-2 w-2 bg-[#FFB900]" />
                </span>
                Continue with Microsoft
              </button>
            )}
          </div>
          <div role="separator" className="my-5 flex items-center gap-3 text-[12px] text-muted">
            <span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" />
          </div>
        </>
      )}

      {sp.get("reset") && <p role="status" className="mt-4 text-[13px] text-success">Password saved — sign in with it below.</p>}
      <form onSubmit={withPassword} className={anySocial ? "" : "mt-6"} noValidate>
        <label htmlFor="email" className="mb-1.5 block text-[13px] font-semibold">Work email</label>
        <input
          id="email"
          type="email"
          autoComplete="email"
          autoFocus
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@company.com"
          className={`${field} h-10 text-sm`}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "email-error" : undefined}
        />
        {/* Arriving from an invite: the invite promised a code, so skip the password box */}
        {!fromInvite && (
          <>
            <div className="mt-3 mb-1.5 flex items-baseline justify-between">
              <label htmlFor="password" className="text-[13px] font-semibold">Password</label>
              <Link href={`/sign-in/reset${email ? `?email=${encodeURIComponent(email.trim())}` : ""}`} className="text-[13px] font-semibold text-brand-text">Forgot password?</Link>
            </div>
            <input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Leave empty to get a code by email" className={`${field} h-10 text-sm`} />
          </>
        )}
        {error && <p id="email-error" role="alert" className="mt-2 text-[13px] text-danger">{error}</p>}
        <button type="submit" disabled={busy} className={`${btn.primary} mt-3 h-11 w-full text-sm`}>
          {busy ? "Please wait…" : password ? "Sign in" : "Send code"}
        </button>
        {password && (
          <button type="button" onClick={() => void sendCode()} disabled={busy} className={`${btn.ghost} mt-2 h-10 w-full text-[13px]`}>Send a code instead</button>
        )}
      </form>
      {!fromInvite && (
        <p className="mt-5 text-center text-[14px] text-text2">
          {creating ? (
            <>Already have an organisation? <Link href="/sign-in" className="font-bold text-brand-text hover:underline">Sign in</Link></>
          ) : (
            <>New here? <Link href={`/sign-in?next=${encodeURIComponent("/create-organisation")}${email ? `&email=${encodeURIComponent(email.trim())}` : ""}`} className="font-bold text-brand-text hover:underline">Create an organisation</Link></>
          )}
        </p>
      )}
    </>
  );
}
