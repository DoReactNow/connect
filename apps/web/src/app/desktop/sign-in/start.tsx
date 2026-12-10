"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Logo } from "@/components/logo";
import { btn, field } from "@/components/ui";
import { authClient } from "@/lib/auth-client";

type Provider = "google" | "microsoft" | "sso";
const NAMES: Record<Provider, string> = { google: "Google", microsoft: "Microsoft", sso: "single sign-on" };

/** Something's wrong with the link or the set-up: say what to do in the app. */
export function DesktopProblem({ title, text }: { title: string; text: string }) {
  return (
    <>
      <Logo size={36} />
      <h1 className="mt-6 mb-1.5 text-[22px] leading-[28px] font-bold">{title}</h1>
      <p className="text-[14px] leading-[21px] text-text2">{text}</p>
    </>
  );
}

/**
 * Step 1 in the browser: sign in with the provider the person chose in the desktop app. Google / Microsoft start by
 * themselves; single sign-on asks for the work email first. Already signed in here → offer to continue as that person.
 */
export function DesktopStart({ provider, done, retry, signedInAs, failed }: { provider: Provider; done: string; retry: string; signedInAs: string | null; failed: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(failed ? `Signing in with ${NAMES[provider]} didn’t finish. Try again.` : null);
  const [email, setEmail] = useState("");
  const started = useRef(false);

  async function social(p: "google" | "microsoft") {
    setError(null);
    setBusy(true);
    const { error } = await authClient.signIn.social({ provider: p, callbackURL: done, errorCallbackURL: retry });
    if (error) {
      setBusy(false);
      setError(error.message ?? "Sign-in failed.");
    }
  }

  async function withSso(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const clean = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return setError("Enter your work email.");
    setBusy(true);
    try {
      const res = await fetch("/api/auth/sign-in/sso", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: clean, callbackURL: done, errorCallbackURL: `${retry}&sso=failed` }) });
      const data = (await res.json().catch(() => null)) as { url?: string; message?: string } | null;
      if (res.ok && data?.url) return void (window.location.href = data.url);
      setError(res.status === 404 || /provider/i.test(data?.message ?? "") ? "Single sign-on isn’t set up for that email’s company." : (data?.message ?? "Couldn’t start single sign-on."));
    } catch {
      setError("Couldn’t reach JD Connect — check your connection.");
    }
    setBusy(false);
  }

  // Google / Microsoft: go straight on (one click less), unless someone is already signed in here or it just failed
  useEffect(() => {
    if (started.current || signedInAs || failed || provider === "sso") return;
    started.current = true;
    void social(provider);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <Logo size={36} />
      <h1 className="mt-6 mb-1.5 text-[22px] leading-[28px] font-bold">Sign in to the JD Connect app</h1>
      <p className="text-[14px] leading-[21px] text-text2">
        You’re signing in to the JD Connect desktop app on this computer. When you’re done, your browser sends you back to the app.
      </p>
      {signedInAs && (
        <div className="mt-5 rounded-xl border border-border p-4">
          <p className="text-[13px] text-text2">Signed in here as</p>
          <p className="mt-0.5 text-[15px] font-semibold break-all">{signedInAs}</p>
          <Link href={done} className={`${btn.primary} mt-3 h-11 w-full text-sm`}>Continue as {signedInAs}</Link>
        </div>
      )}
      {provider === "sso" ? (
        <form onSubmit={withSso} className="mt-5" noValidate>
          <label htmlFor="email" className="mb-1.5 block text-[13px] font-semibold">Work email</label>
          <input id="email" type="email" autoComplete="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" className={`${field} h-10 text-sm`} aria-invalid={Boolean(error)} />
          <button type="submit" disabled={busy} className={`${signedInAs ? btn.secondary : btn.primary} mt-3 h-11 w-full text-sm`}>
            {busy ? "Please wait…" : signedInAs ? "Use another account (SSO)" : "Continue with SSO"}
          </button>
        </form>
      ) : (
        <button type="button" onClick={() => void social(provider)} disabled={busy} className={`${signedInAs ? btn.secondary : btn.primary} mt-5 h-11 w-full text-sm`}>
          {busy ? `Opening ${NAMES[provider]}…` : signedInAs ? `Use another ${NAMES[provider]} account` : `Continue with ${NAMES[provider]}`}
        </button>
      )}
      {error && <p role="alert" className="mt-3 text-[13px] text-danger">{error}</p>}
    </>
  );
}

/**
 * Step 2: back from the provider. Opens the app with the one-time code (connect://auth?code=…) and says what to do.
 * The code works once and only for about a minute.
 */
export function DesktopDone({ link, email, ttlMs }: { link: string; email: string; ttlMs: number }) {
  const [expired, setExpired] = useState(false);
  const opened = useRef(false);
  useEffect(() => {
    if (!opened.current) {
      opened.current = true;
      window.location.href = link;
    }
    const t = setTimeout(() => setExpired(true), ttlMs);
    return () => clearTimeout(t);
  }, [link, ttlMs]);
  return (
    <>
      <Logo size={36} />
      <h1 className="mt-6 mb-1.5 text-[22px] leading-[28px] font-bold">You can go back to JD Connect</h1>
      <p className="text-[14px] leading-[21px] text-text2">
        Signed in as <b className="break-all text-text">{email}</b>. If your browser asks, choose <b className="text-text">Open JD Connect</b>. You can close this tab afterwards.
      </p>
      {expired ? (
        <p role="status" className="mt-5 text-[13px] text-text2">This link has expired. If JD Connect didn’t sign you in, start again in the app.</p>
      ) : (
        <a href={link} className={`${btn.primary} mt-5 h-11 w-full text-sm`}>Open JD Connect</a>
      )}
    </>
  );
}
