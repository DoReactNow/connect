"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { PasswordResetForm } from "./password-reset";
import { useT } from "@/lib/i18n/client";

/** My profile → Password: set one (first time) or change it, confirmed with a code sent to your email. */
export function ProfilePassword({ email, hasPassword }: { email: string; hasPassword: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  if (done) return <p role="status" className="mt-3 text-[13px] text-success">{t("settings.profile.passwordSaved")}</p>;
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-3 rounded-md px-3 py-2 text-[14px] font-semibold text-text shadow-[inset_0_0_0_1px_var(--c-border2)] hover:bg-hover">
        {hasPassword ? t("settings.profile.changePassword") : t("settings.profile.setPassword")}
      </button>
    );
  return (
    <div className="mt-3">
      <PasswordResetForm
        initialEmail={email}
        lockEmail
        onDone={async (e, password) => {
          // Saving a password signs out every device (safety); sign this one straight back in.
          await authClient.signIn.email({ email: e, password });
          setDone(true);
        }}
      />
    </div>
  );
}
