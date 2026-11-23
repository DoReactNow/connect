"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Logo } from "@/components/logo";
import { btn, field } from "@/components/ui";
import { authClient } from "@/lib/auth-client";

export function SignInForm({ providers }: { providers: { google: boolean; microsoft: boolean } }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const clean = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return setError("Enter a valid work email.");
    setBusy(true);
    const { error } = await authClient.emailOtp.sendVerificationOtp({ email: clean, type: "sign-in" });
    setBusy(false);
    if (error) return setError(error.status === 429 ? "Too many attempts. Wait a minute and try again." : (error.message ?? "Could not send the code."));
    router.push(`/sign-in/verify?email=${encodeURIComponent(clean)}`);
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
      <p className="text-[13px] leading-[19px] text-text2">Chat and tasks for your whole team.</p>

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

      <form onSubmit={sendCode} className={anySocial ? "" : "mt-6"} noValidate>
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
        {error && <p id="email-error" role="alert" className="mt-2 text-[13px] text-danger">{error}</p>}
        <button type="submit" disabled={busy} className={`${btn.primary} mt-3 h-11 w-full text-sm`}>
          {busy ? "Sending…" : "Send code"}
        </button>
      </form>
    </>
  );
}
