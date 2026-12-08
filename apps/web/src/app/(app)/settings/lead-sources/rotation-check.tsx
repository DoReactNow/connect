"use client";

import { useRouter } from "next/navigation";
import { toast } from "@/components/toast";
import { tNow } from "@/lib/i18n/client";
import { useState, useTransition } from "react";
import { setRotationMember } from "../lead-actions";

/** One person's "in this website's rotation" tick box — saves straight away. */
export function RotationCheck({ sourceId, userId, name, on }: { sourceId: string; userId: string; name: string; on: boolean }) {
  const router = useRouter();
  const [v, setV] = useState(on);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <input
        type="checkbox"
        aria-label={`${name} gets leads from this website`}
        checked={v}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.checked;
          setV(next);
          setError(null);
          start(async () => {
            const r = await setRotationMember(sourceId, userId, next);
            if (!r.ok) { setV(!next); setError(r.error); } else { toast(tNow("common.saved"), { tone: "success", duration: 2000 }); router.refresh(); }
          });
        }}
        className="h-4 w-4 flex-none accent-[var(--c-brand)]"
      />
      {error && <span role="alert" className="text-[12px] text-danger">{error}</span>}
    </>
  );
}
