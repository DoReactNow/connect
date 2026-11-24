"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Logo } from "@/components/logo";
import { PasswordResetForm } from "@/components/password-reset";
import { authClient } from "@/lib/auth-client";

export function ResetPasswordPage({ email }: { email: string }) {
  const router = useRouter();
  return (
    <>
      <Logo size={36} />
      <h1 className="mt-7 mb-1.5 text-[24px] leading-[30px] font-bold">Forgot or set your password</h1>
      <p className="mb-6 text-[13px] leading-[19px] text-text2">We’ll email you a code, then you choose a new password. Use this the first time too.</p>
      <PasswordResetForm
        initialEmail={email}
        onDone={async (e, password) => {
          const { data, error } = await authClient.signIn.email({ email: e, password });
          router.push(error ? `/sign-in?email=${encodeURIComponent(e)}&reset=1` : data && "twoFactorRedirect" in data ? "/sign-in/two-factor" : "/");
          router.refresh();
        }}
      />
      <Link href="/sign-in" className="mt-5 inline-block text-[13px] font-semibold text-brand-text">← Back to sign in</Link>
    </>
  );
}
