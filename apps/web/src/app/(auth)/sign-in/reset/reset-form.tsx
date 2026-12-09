"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "@/components/logo";
import { PasswordResetForm } from "@/components/password-reset";
import { authClient } from "@/lib/auth-client";
import { useT } from "@/lib/i18n/client";

export function ResetPasswordPage({ email }: { email: string }) {
  const t = useT();
  const router = useRouter();
  // The sign-in page hands the typed email over in this tab's storage (not the address bar)
  const [saved, setSaved] = useState("");
  useEffect(() => {
    if (email) return;
    try { setSaved(sessionStorage.getItem("connect.signin.email") ?? ""); } catch { /* storage blocked */ }
  }, [email]);
  return (
    <>
      <Logo size={36} />
      <h1 className="mt-7 mb-1.5 text-[24px] leading-[30px] font-bold">{t("auth.reset.title")}</h1>
      <p className="mb-6 text-[13px] leading-[19px] text-text2">{t("auth.reset.intro")}</p>
      <PasswordResetForm
        key={saved}
        initialEmail={email || saved}
        onDone={async (e, password) => {
          const { data, error } = await authClient.signIn.email({ email: e, password });
          if (error) try { sessionStorage.setItem("connect.signin.email", e); } catch { /* storage blocked */ }
          router.push(error ? "/sign-in?reset=1" : data && "twoFactorRedirect" in data ? "/sign-in/two-factor" : "/");
          router.refresh();
        }}
      />
      <Link href="/sign-in" className="mt-5 inline-block text-[13px] font-semibold text-brand-text">{t("auth.reset.backToSignIn")}</Link>
    </>
  );
}
