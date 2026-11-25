"use client";

import { useRouter } from "next/navigation";

/** "Back" for error / not-found pages: browser back, or Home when there's nothing to go back to. */
export function BackButton({ className, label = "Back" }: { className?: string; label?: string }) {
  const router = useRouter();
  return (
    <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push("/"))} className={className}>
      {label}
    </button>
  );
}
