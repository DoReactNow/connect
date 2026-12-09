"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Icon } from "@/components/icons";
import { btn } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { reportClientError } from "@/lib/report-error";

/** Something broke while showing a page inside the app. The rail and top bar stay; this replaces the page. */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useT();
  useEffect(() => {
    console.error(error);
    reportClientError(error, { boundary: "app", digest: error.digest ?? null });
  }, [error]);
  return (
    <div className="flex min-h-[60vh] items-center justify-center py-10">
      <div role="alert" className="flex max-w-[420px] flex-col items-center text-center">
        <span className="inline-flex h-16 w-16 items-center justify-center rounded-[20px] bg-danger-tint text-danger"><Icon name="alert" size={28} /></span>
        <h1 className="mt-[18px] mb-1.5 text-[20px] font-bold text-text">{t("errors.wrongTitle")}</h1>
        <p className="text-[14px] leading-[21px] text-text2">{t("errors.wrongBody")}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={reset} className={`${btn.primary} h-9 px-4 text-[13px]`}>{t("common.retry")}</button>
          <Link href="/" className={`${btn.secondary} h-9 px-4 text-[13px]`}><Icon name="home" size={15} />{t("common.goHome")}</Link>
        </div>
        {error.digest && <p className="mt-5 text-[12px] text-muted">{t("errors.wrongCode")} <span className="tnum font-mono select-all">{error.digest}</span></p>}
      </div>
    </div>
  );
}
