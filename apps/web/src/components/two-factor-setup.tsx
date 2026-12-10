"use client";

import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
import { recordTwoFactorChange } from "@/app/(app)/settings/people-actions";
import { authClient } from "@/lib/auth-client";
import { btn, field } from "./ui";
import { confirmDialog } from "./dialog";

type Step = { kind: "idle" } | { kind: "scan"; uri: string; secret: string; codes: string[] } | { kind: "codes"; codes: string[] };

function secretOf(uri: string) {
  try {
    return new URL(uri).searchParams.get("secret") ?? "";
  } catch {
    return "";
  }
}

function BackupCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([`JD Connect backup codes — each works once.\n\n${codes.join("\n")}\n`], { type: "text/plain" }));
    a.download = "connect-backup-codes.txt";
    a.click();
  };
  return (
    <div>
      <p className="text-[13px] text-text2">Save these backup codes somewhere safe. Each one works once if you lose your phone.</p>
      <ul className="mt-3 grid grid-cols-2 gap-1.5 font-mono text-[14px] sm:grid-cols-5">
        {codes.map((c) => <li key={c} className="rounded-md bg-well px-2 py-1 text-center">{c}</li>)}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={download} className={`${btn.secondary} h-9 px-3 text-[13px]`}>Download</button>
        <button type="button" onClick={() => void navigator.clipboard?.writeText(codes.join("\n"))} className={`${btn.secondary} h-9 px-3 text-[13px]`}>Copy</button>
        <button type="button" onClick={onDone} className={`${btn.primary} h-9 px-3 text-[13px]`}>I’ve saved them</button>
      </div>
    </div>
  );
}

/** Turn two-step sign-in (authenticator app) on or off for yourself. */
export function TwoFactorSetup({ enabled, hasPassword, onEnabled }: { enabled: boolean; hasPassword: boolean; onEnabled?: () => void }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>({ kind: "idle" });
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pw = hasPassword ? { password } : {};

  const fail = (e: { message?: string; status?: number } | null | undefined, fallback: string) => {
    setBusy(false);
    setError(e?.status === 429 ? "Too many tries — wait a few seconds." : (e?.message ?? fallback));
  };

  async function start() {
    setError(null);
    if (hasPassword && !password) return setError("Enter your password first.");
    setBusy(true);
    const { data, error } = await authClient.twoFactor.enable({ ...(pw as { password: string }), method: "totp" });
    if (error || !data || data.method !== "totp") return fail(error, "Couldn’t start set-up");
    setBusy(false);
    setStep({ kind: "scan", uri: data.totpURI, secret: secretOf(data.totpURI), codes: data.backupCodes });
  }

  async function verify() {
    if (step.kind !== "scan") return;
    setError(null);
    setBusy(true);
    const { error } = await authClient.twoFactor.verifyTotp({ code: code.trim() });
    if (error) return fail(error, "That code didn’t work — check the time on your phone and try again.");
    await recordTwoFactorChange();
    setBusy(false);
    setStep({ kind: "codes", codes: step.codes });
  }

  async function turnOff() {
    setError(null);
    if (hasPassword && !password) return setError("Enter your password to turn it off.");
    if (!(await confirmDialog({ title: "Turn off two-step sign-in?", body: "Signing in will only need your password or email code.", confirmLabel: "Turn off", danger: true }))) return;
    setBusy(true);
    const { error } = await authClient.twoFactor.disable(pw as { password: string });
    if (error) return fail(error, "Couldn’t turn it off");
    await recordTwoFactorChange();
    setBusy(false);
    setPassword("");
    router.refresh();
  }

  async function newCodes() {
    setError(null);
    if (hasPassword && !password) return setError("Enter your password first.");
    setBusy(true);
    const { data, error } = await authClient.twoFactor.generateBackupCodes(pw as { password: string });
    if (error || !data) return fail(error, "Couldn’t make new codes");
    setBusy(false);
    setStep({ kind: "codes", codes: data.backupCodes });
  }

  const pwField = hasPassword && (
    <input type="password" autoComplete="current-password" aria-label="Your password" placeholder="Your JD Connect password" value={password} onChange={(e) => setPassword(e.target.value)} className={`${field} h-10 max-w-[280px] text-sm`} />
  );

  if (step.kind === "codes")
    return (
      <BackupCodes
        codes={step.codes}
        onDone={() => {
          setStep({ kind: "idle" });
          setPassword("");
          onEnabled?.();
          router.refresh();
        }}
      />
    );

  if (step.kind === "scan")
    return (
      <div className="flex flex-col gap-3">
        <ol className="list-decimal pl-5 text-[13px] text-text2">
          <li>Open an authenticator app on your phone (Google Authenticator, Microsoft Authenticator, 1Password…).</li>
          <li>Add an account and scan this code:</li>
        </ol>
        {/* Drawn in the browser — the secret never goes to a QR service. White box so it scans in dark mode too. */}
        <div className="w-fit rounded-xl bg-white p-3 shadow-[inset_0_0_0_1px_var(--c-border)]">
          <QRCodeSVG value={step.uri} size={168} level="M" aria-label="QR code for your authenticator app" />
        </div>
        <p className="text-[12px] text-text2">Can’t scan? Choose “Enter a setup key” (time-based) and type:</p>
        <code className="w-fit rounded-md bg-well px-3 py-2 font-mono text-[15px] tracking-wider select-all">{step.secret.match(/.{1,4}/g)?.join(" ")}</code>
        <p className="text-[12px] text-text2">On this phone? <a href={step.uri} className="font-semibold text-brand-text">Open in authenticator app</a></p>
        <label htmlFor="totp-code" className="text-[13px] font-semibold">3. Enter the 6-digit code it shows</label>
        <div className="flex flex-wrap gap-2">
          <input id="totp-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className={`${field} h-10 max-w-[160px] text-center font-mono text-lg tracking-[0.3em]`} />
          <button type="button" onClick={() => void verify()} disabled={busy || code.length < 6} className={`${btn.primary} h-10 px-4 text-sm`}>{busy ? "Checking…" : "Turn on"}</button>
          <button type="button" onClick={() => setStep({ kind: "idle" })} className={`${btn.ghost} h-10 px-3 text-sm`}>Cancel</button>
        </div>
        {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
      </div>
    );

  return (
    <div className="flex flex-col gap-3">
      {enabled ? (
        <p className="text-[13px]"><span className="font-semibold text-success">On.</span> After your password or email code, JD Connect asks for a code from your authenticator app.</p>
      ) : (
        <p className="text-[13px] text-text2">Off. Add a code from an authenticator app on your phone after your password or email code — so a stolen password or inbox isn’t enough.</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {pwField}
        {enabled ? (
          <>
            <button type="button" onClick={() => void newCodes()} disabled={busy} className={`${btn.secondary} h-10 px-3 text-sm`}>New backup codes</button>
            <button type="button" onClick={() => void turnOff()} disabled={busy} className={`${btn.secondary} h-10 px-3 text-sm text-danger`}>Turn off</button>
          </>
        ) : (
          <button type="button" onClick={() => void start()} disabled={busy} className={`${btn.primary} h-10 px-4 text-sm`}>{busy ? "Please wait…" : "Set up two-step sign-in"}</button>
        )}
      </div>
      {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
    </div>
  );
}
