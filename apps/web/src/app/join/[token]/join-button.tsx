"use client";

import { useState, useTransition } from "react";
import { btn } from "@/components/ui";
import { joinWithLinkAction } from "../actions";

export function JoinButton({ token, label }: { token: string; label: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={pending}
        className={`${btn.primary} mt-6 h-11 w-full text-sm`}
        onClick={() =>
          start(async () => {
            const r = await joinWithLinkAction(token); // redirects to chat on success
            if (r && !r.ok) setError(r.error);
          })
        }
      >
        {pending ? "Joining…" : label}
      </button>
      {error && <p role="alert" className="mt-2 text-[13px] text-danger">{error}</p>}
    </>
  );
}
