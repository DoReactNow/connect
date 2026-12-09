"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Search page: Esc goes back to where you were (unless a filter menu or dialog is open — Esc closes that first). */
export function EscBack() {
  const router = useRouter();
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('[role="dialog"], [role="menu"], [role="listbox"], [aria-expanded="true"]')) return;
      if (window.history.length > 1) router.back();
      else router.push("/");
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [router]);
  return null;
}
