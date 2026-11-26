"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { btn, field } from "@/components/ui";
import { saveProfile } from "../profile-actions";

/** First sign-in (or a name with only one word): first and last name, both required. */
export function WelcomeForm({ first = "", last = "" }: { first?: string; last?: string }) {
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
          First name
          <input name="firstName" required defaultValue={first} autoFocus autoComplete="given-name" placeholder="e.g. Ravi" maxLength={30} className={`${field} h-10 text-sm font-normal`} aria-invalid={Boolean(error)} />
        </label>
        <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
          Last name
          <input name="lastName" required defaultValue={last} autoComplete="family-name" placeholder="e.g. Kumar" maxLength={30} className={`${field} h-10 text-sm font-normal`} aria-invalid={Boolean(error)} />
        </label>
      </div>
      {error && <p role="alert" className="mt-2 text-[13px] text-danger">{error}</p>}
      <button type="submit" disabled={pending} className={`${btn.primary} mt-4 h-11 w-full text-sm`}>{pending ? "Saving…" : "Continue"}</button>
    </form>
  );
}
