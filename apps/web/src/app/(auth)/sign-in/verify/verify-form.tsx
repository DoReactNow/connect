"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { btn, field } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { useT } from "@/lib/i18n/client";

const RESEND_AFTER = 45;

export function VerifyForm({ email: fromUrl, next = "/" }: { email: string; next?: string }) {
  const tr = useT();
  const router = useRouter();
  const [email, setEmail] = useState(fromUrl);
  useEffect(() => {
    if (fromUrl) {
      try { sessionStorage.setItem("connect.signin.email", fromUrl); window.history.replaceState(null, "", window.location.pathname + (next !== "/" ? `?next=${encodeURIComponent(next)}` : "")); } catch { /* keep it in the address */ }
      return;
    }
    let saved: string | null = null;
    try { saved = sessionStorage.getItem("connect.signin.email"); } catch { /* blocked */ }
    if (saved) setEmail(saved);
    else router.replace("/sign-in");
  }, [fromUrl, next, router]);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [wait, setWait] = useState(RESEND_AFTER);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const form = useRef<HTMLFormElement>(null);
  const tried = useRef("");

  /** Six boxes (design AuthOTP). Typing, pasting or the phone's code autofill can put several digits in one box. */
  function fill(at: number, raw: string) {
    let digits = raw.replace(/\D/g, "");
    if (digits.length > 6) digits = digits.slice(-6);
    const cur = code.padEnd(6, " ").split("");
    if (!digits) {
      cur[at] = " ";
      setCode(cur.join("").trimEnd());
      return;
    }
    const start = digits.length >= 6 ? 0 : at; // a whole code always starts at the first box
    digits.slice(0, 6 - start).split("").forEach((d, i) => (cur[start + i] = d));
    setCode(cur.join("").trimEnd());
    setError(null);
    const focusAt = Math.min(5, start + digits.length);
    requestAnimationFrame(() => boxes.current[focusAt]?.focus());
  }
  // Auto-submit once all six digits are in (each code is tried once; change a digit to try again)
  useEffect(() => {
    if (/^\d{6}$/.test(code) && tried.current !== code && !busy) form.current?.requestSubmit();
  }, [code, busy]);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^\d{6}$/.test(code)) return setError(tr("auth.verify.enterCode"));
    tried.current = code;
    setBusy(true);
    const { data, error } = await authClient.signIn.emailOtp({ email, otp: code });
    if (error) {
      setBusy(false);
      return setError(error.message?.toLowerCase().includes("expired") ? tr("auth.verify.expired") : tr("auth.verify.wrong"));
    }
    if (data && "twoFactorRedirect" in data) return router.replace(`/sign-in/two-factor?next=${encodeURIComponent(next)}`); // two-step sign-in
    router.replace(next);
    router.refresh();
  }

  const [resending, setResending] = useState(false);
  async function resend() {
    if (resending) return; // a double click sent two codes (the first one then stopped working)
    setError(null);
    setResending(true);
    const { error } = await authClient.emailOtp.sendVerificationOtp({ email, type: "sign-in" });
    setResending(false);
    if (error) return setError(error.status === 429 ? tr("auth.verify.tooMany") : tr("auth.verify.couldNotResend"));
    setInfo(tr("auth.verify.newCodeSent"));
    setWait(RESEND_AFTER);
  }

  const mm = Math.floor(wait / 60);
  const ss = String(wait % 60).padStart(2, "0");

  return (
    <>
      <Link href={next !== "/" ? `/sign-in?next=${encodeURIComponent(next)}` : "/sign-in"} className={`${btn.ghost} -ml-2 h-8 gap-1 px-2 text-[13px] text-text2`}><Icon name="right" size={15} className="rotate-180" />{tr("common.back")}</Link>
      <div className="mt-[18px] flex h-12 w-12 items-center justify-center rounded-[14px] bg-tint text-brand-text"><Icon name="mail" size={22} /></div>
      <h1 className="mt-[18px] mb-1.5 text-[24px] leading-[30px] font-bold">{tr("auth.verify.title")}</h1>
      <p className="text-[13px] leading-[19px] text-text2">
        {tr("auth.verify.sentPre")} <strong className="font-semibold text-text">{email}</strong>{tr("auth.verify.sentPost")}
      </p>

      <form ref={form} onSubmit={verify} className="mt-6" noValidate>
        <fieldset className="m-0 border-0 p-0">
          <legend className="sr-only">{tr("auth.verify.legend")}</legend>
          <div className="flex justify-between gap-2" onPaste={(e) => { const t = e.clipboardData.getData("text"); if (/\d/.test(t)) { e.preventDefault(); fill(t.replace(/\D/g, "").length >= 6 ? 0 : Math.max(0, boxes.current.findIndex((b) => b === document.activeElement)), t); } }}>
            {Array.from({ length: 6 }, (_, i) => (
              <input
                key={i}
                ref={(el) => { boxes.current[i] = el; }}
                id={i === 0 ? "code" : undefined}
                aria-label={tr("auth.verify.digit", { n: i + 1 })}
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete={i === 0 ? "one-time-code" : "off"}
                autoFocus={i === 0}
                maxLength={6}
                value={code[i]?.trim() ?? ""}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => {
                  const v = e.target.value.replace(/\D/g, "");
                  const old = code[i]?.trim() ?? "";
                  fill(i, v.length === 2 && old && v.includes(old) ? v.replace(old, "") : v); // typed over a filled box
                }}
                onKeyDown={(e) => {
                  if (e.key === "Backspace" && !code[i]?.trim() && i > 0) { e.preventDefault(); fill(i - 1, ""); boxes.current[i - 1]?.focus(); }
                  if (e.key === "ArrowLeft" && i > 0) { e.preventDefault(); boxes.current[i - 1]?.focus(); }
                  if (e.key === "ArrowRight" && i < 5) { e.preventDefault(); boxes.current[i + 1]?.focus(); }
                }}
                className={`${field} tnum h-[60px] w-full max-w-[52px] p-0 text-center text-[24px] font-bold`}
                aria-invalid={Boolean(error)}
              />
            ))}
          </div>
        </fieldset>
        {error && <p role="alert" className="mt-2 text-[13px] text-danger">{error}</p>}
        {info && !error && <p role="status" className="mt-2 text-[13px] text-success">{info}</p>}
        <button type="submit" disabled={busy || !/^\d{6}$/.test(code)} className={`${btn.primary} mt-5 h-11 w-full text-sm`}>
          {busy ? tr("auth.verify.verifying") : tr("auth.verify.verify")}
        </button>
      </form>

      <p className="mt-4 text-center text-[13px] text-text2">
        {tr("auth.verify.didntGet")}{" "}
        {wait > 0 ? (
          <span className="tnum">{tr("auth.verify.resendIn", { time: `${mm}:${ss}` })}</span>
        ) : (
          <button type="button" onClick={resend} disabled={resending} className="font-semibold text-brand-text hover:underline disabled:opacity-50">{tr("auth.verify.resend")}</button>
        )}{" "}
        · <Link href={next !== "/" ? `/sign-in?next=${encodeURIComponent(next)}` : "/sign-in"} className="font-semibold text-brand-text hover:underline">{tr("auth.verify.differentEmail")}</Link>
      </p>
    </>
  );
}
