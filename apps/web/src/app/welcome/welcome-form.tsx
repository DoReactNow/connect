"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { btn, field } from "@/components/ui";
import { saveProfile } from "../profile-actions";

export function WelcomeForm() {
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
      <label htmlFor="name" className="mb-1.5 block text-[13px] font-semibold">Full name</label>
      <input id="name" name="name" autoFocus autoComplete="name" placeholder="e.g. Ravi Kumar" className={`${field} h-10 text-sm`} aria-invalid={Boolean(error)} />
      {error && <p role="alert" className="mt-2 text-[13px] text-danger">{error}</p>}
      <button type="submit" disabled={pending} className={`${btn.primary} mt-3 h-11 w-full text-sm`}>{pending ? "Saving…" : "Continue"}</button>
    </form>
  );
}
