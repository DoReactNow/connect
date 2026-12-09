"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { btn, field } from "@/components/ui";
import { saveProfile } from "../profile-actions";
import { useT } from "@/lib/i18n/client";

/** First sign-in (or a name with only one word): first and last name, both required. */
export function WelcomeForm({ first = "", last = "" }: { first?: string; last?: string }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="mt-6"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        start(async () => {
          const r = await saveProfile(fd);
          if (!r.ok) return setError(r.error);
          router.replace("/");
          router.refresh();
        });
      }}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
          {t("auth.welcome.firstName")}
          <input name="firstName" required defaultValue={first} autoFocus autoComplete="given-name" placeholder={t("auth.welcome.firstPlaceholder")} maxLength={30} className={`${field} h-10 text-sm font-normal`} aria-invalid={Boolean(error)} />
        </label>
        <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
          {t("auth.welcome.lastName")}
          <input name="lastName" required defaultValue={last} autoComplete="family-name" placeholder={t("auth.welcome.lastPlaceholder")} maxLength={30} className={`${field} h-10 text-sm font-normal`} aria-invalid={Boolean(error)} />
        </label>
      </div>
      {error && <p role="alert" className="mt-2 text-[13px] text-danger">{error}</p>}
      <button type="submit" disabled={pending} className={`${btn.primary} mt-4 h-11 w-full text-sm`}>{pending ? t("common.saving") : t("auth.signIn.continue")}</button>
    </form>
  );
}
