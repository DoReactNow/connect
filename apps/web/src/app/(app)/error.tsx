"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Icon } from "@/components/icons";
import { btn } from "@/components/ui";

/** Something broke while showing a page inside the app. The rail and top bar stay; this replaces the page. */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="flex min-h-[60vh] items-center justify-center py-10">
      <div role="alert" className="flex max-w-[420px] flex-col items-center text-center">
        <span className="inline-flex h-16 w-16 items-center justify-center rounded-[20px] bg-danger-tint text-danger"><Icon name="alert" size={28} /></span>
        <h1 className="mt-[18px] mb-1.5 text-[20px] font-bold text-text">Something went wrong</h1>
        <p className="text-[14px] leading-[21px] text-text2">This page couldn’t load. Nothing you saved is lost — try again, or go back to Home.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={reset} className={`${btn.primary} h-9 px-4 text-[13px]`}>Try again</button>
          <Link href="/" className={`${btn.secondary} h-9 px-4 text-[13px]`}><Icon name="home" size={15} />Go to Home</Link>
        </div>
        {error.digest && <p className="mt-5 text-[12px] text-muted">If it keeps happening, tell support this code: <span className="tnum font-mono select-all">{error.digest}</span></p>}
      </div>
    </div>
  );
}
