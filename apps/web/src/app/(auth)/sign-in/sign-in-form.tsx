"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "@/components/logo";
import { btn, field } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { safeNext } from "@/lib/next-path";

const EMAIL_KEY = "connect.signin.email";

export function SignInForm({ providers, mode = "signin" }: { providers: { google: boolean; microsoft: boolean; sso?: boolean }; mode?: "signin" | "signup" }) {
  const router = useRouter();
  const sp = useSearchParams();
  const asked = safeNext(sp.get("next")); // e.g. back to an invite link
  const fromInvite = asked.startsWith("/invite/") || asked.startsWith("/join/"); // emailed invite or the org invite link
  // Sign up (2026-11-26): email → code → first + last name → /start (join your company or create one)
  const signup = mode === "signup" || asked === "/create-organisation";
  const next = signup && !fromInvite ? "/start" : asked;
  // The email moves between Sign in / Sign up / Forgot password in this tab's storage, not the address bar (QA P3)
  const [email, setEmail] = useState(sp.get("email") ?? "");
  useEffect(() => {
    const fromLink = sp.get("email"); // e.g. an invite page's "Sign in" link: keep it, then tidy the address
    if (fromLink) {
      try {
        sessionStorage.setItem(EMAIL_KEY, fromLink.trim().toLowerCase());
        const q = new URLSearchParams(window.location.search);
        q.delete("email");
        window.history.replaceState(null, "", window.location.pathname + (q.size ? `?${q}` : ""));
      } catch { /* storage blocked: leave it */ }
      return;
    }
    try {
      const saved = sessionStorage.getItem(EMAIL_KEY);
      if (saved) setEmail((e) => e || saved);
    } catch { /* storage blocked */ }
  }, [sp]);
  /** Remember the typed email for the page we're going to (Sign up, Forgot password, the code page). */
  const keepEmail = () => {
    try {
      if (email.trim()) sessionStorage.setItem(EMAIL_KEY, email.trim().toLowerCase());
    } catch { /* storage blocked */ }
  };
  const withNext = (path: string) => (asked !== "/" ? `${path}?next=${encodeURIComponent(asked)}` : path);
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
    if (error && error.status === 403 && error.message) return setError(error.message); // e.g. "Your company signs in with single sign-on"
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
    // QA round 3 (bug 11): the email stays out of the address bar (browser history, server logs); this tab remembers it
    let stored = false;
    try { sessionStorage.setItem(EMAIL_KEY, clean); stored = true; } catch { /* storage blocked: fall back to the address */ }
    const q = new URLSearchParams();
    if (!stored) q.set("email", clean);
    if (next !== "/") q.set("next", next);
    router.push(`/sign-in/verify${q.size ? `?${q}` : ""}`);
  }

  async function social(provider: "google" | "microsoft") {
    setError(null);
    // Back to where they were going (an invite link, a chat link); a fresh sign-up with nowhere to go → /start (QA P1-12)
    const { error } = await authClient.signIn.social({ provider, callbackURL: next });
    if (error) setError(error.message ?? "Sign-in failed.");
  }

  /** Single sign-on (R2-8): the work email's domain picks the company's identity provider, then we go there. */
  async function withSso() {
    setError(null);
    const clean = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return setError("Enter your work email first, then choose Continue with SSO.");
    setBusy(true);
    try {
      const res = await fetch("/api/auth/sign-in/sso", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: clean, callbackURL: next, errorCallbackURL: "/sign-in?sso=failed" }) });
      const data = (await res.json().catch(() => null)) as { url?: string; message?: string } | null;
      if (res.ok && data?.url) return void (window.location.href = data.url);
      setError(res.status === 404 || /provider/i.test(data?.message ?? "") ? "Single sign-on isn’t set up for that email’s company. Use a code or password instead." : (data?.message ?? "Couldn’t start single sign-on."));
    } catch {
      setError("Couldn’t reach Connect — check your connection.");
    }
    setBusy(false);
  }

  const anySocial = providers.google || providers.microsoft || Boolean(providers.sso);

  return (
    <>
      <Logo size={36} />
      {/* First screen: two clear choices */}
      {!fromInvite && (
        <div role="tablist" aria-label="Sign in or sign up" className="mt-6 grid grid-cols-2 gap-1 rounded-xl bg-hover p-1">
          <Link role="tab" aria-selected={!signup} href={withNext("/sign-in")} onClick={keepEmail} className={`flex h-9 items-center justify-center rounded-[9px] text-[14px] font-semibold ${!signup ? "bg-surface text-text shadow-sm" : "text-text2 hover:text-text"}`}>Sign in</Link>
          <Link role="tab" aria-selected={signup} href={withNext("/sign-up")} onClick={keepEmail} className={`flex h-9 items-center justify-center rounded-[9px] text-[14px] font-semibold ${signup ? "bg-surface text-text shadow-sm" : "text-text2 hover:text-text"}`}>Sign up</Link>
        </div>
      )}
      <h1 className="mt-6 mb-1.5 text-[24px] leading-[30px] font-bold">{signup ? "Create your Connect account" : fromInvite ? "Sign in to join your team" : "Welcome back"}</h1>
      <p className="text-[13px] leading-[19px] text-text2">
        {signup ? "Use your work email (you@yourcompany.com — not Gmail, Yahoo or Outlook). We’ll send a 6-digit code, no password needed. If your company is already on Connect, you’ll join it next." : "Chat, tasks and leads for your whole team."}
      </p>

      {anySocial && (
        <>
          <div className="mt-6 flex flex-col gap-2.5">
            {providers.google && (
              <button type="button" onClick={() => social("google")} className={`${btn.secondary} h-11 w-full gap-2.5 text-sm`}>
                <span aria-hidden className="inline-block h-[18px] w-[18px] rounded-full" style={{ background: "conic-gradient(#EA4335 0 25%, #FBBC05 0 50%, #34A853 0 75%, #4285F4 0)" }} />
                {signup ? "Sign up with Google" : "Continue with Google"}
              </button>
            )}
            {providers.microsoft && (
              <button type="button" onClick={() => social("microsoft")} className={`${btn.secondary} h-11 w-full gap-2.5 text-sm`}>
                <span aria-hidden className="grid grid-cols-[8px_8px] gap-0.5">
                  <span className="h-2 w-2 bg-[#F25022]" /><span className="h-2 w-2 bg-[#7FBA00]" />
                  <span className="h-2 w-2 bg-[#00A4EF]" /><span className="h-2 w-2 bg-[#FFB900]" />
                </span>
                {signup ? "Sign up with Microsoft" : "Continue with Microsoft"}
              </button>
            )}
            {providers.sso && (
              <button type="button" onClick={() => void withSso()} disabled={busy} className={`${btn.secondary} h-11 w-full gap-2.5 text-sm`}>
                Continue with SSO
              </button>
            )}
          </div>
          <div role="separator" className="my-5 flex items-center gap-3 text-[12px] text-muted">
            <span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" />
          </div>
        </>
      )}

      {sp.get("sso") === "failed" && <p role="alert" className="mt-4 text-[13px] text-danger">Single sign-on didn’t finish. Try again, or ask your admin to check the set-up.</p>}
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
        {!fromInvite && !signup && (
          <>
            <div className="mt-3 mb-1.5 flex items-baseline justify-between">
              <label htmlFor="password" className="text-[13px] font-semibold">Password</label>
              <Link href="/sign-in/reset" onClick={keepEmail} className="text-[13px] font-semibold text-brand-text">Forgot password?</Link>
            </div>
            <input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Leave empty to get a code by email" className={`${field} h-10 text-sm`} />
          </>
        )}
        {error && <p id="email-error" role="alert" className="mt-2 text-[13px] text-danger">{error}</p>}
        <button type="submit" disabled={busy} className={`${btn.primary} mt-3 h-11 w-full text-sm`}>
          {busy ? "Please wait…" : signup ? "Continue" : password ? "Sign in" : "Send code"}
        </button>
        {password && (
          <button type="button" onClick={() => void sendCode()} disabled={busy} className={`${btn.ghost} mt-2 h-10 w-full text-[13px]`}>Send a code instead</button>
        )}
      </form>
      {!fromInvite && (
        <p className="mt-5 text-center text-[14px] text-text2">
          {signup ? (
            <>Already have an account? <Link href="/sign-in" className="font-bold text-brand-text hover:underline">Sign in</Link></>
          ) : (
            <>New to Connect? <Link href={withNext("/sign-up")} onClick={keepEmail} className="font-bold text-brand-text hover:underline">Create an account</Link></>
          )}
        </p>
      )}
    </>
  );
}
