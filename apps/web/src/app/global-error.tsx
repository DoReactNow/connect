"use client";

import "./globals.css";
import { useEffect } from "react";
import { langNow, tNow } from "@/lib/i18n/client";
import { reportClientError } from "@/lib/report-error";

/** Last resort when the whole app (root layout) fails. Has to bring its own <html> and <body>. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = tNow;
  useEffect(() => reportClientError(error, { boundary: "global", digest: error.digest ?? null }), [error]);
  return (
    <html lang={langNow()}>
      <body className="font-sans text-[14px] leading-5 antialiased">
        <main className="flex min-h-dvh items-center justify-center bg-bg p-4">
          <div role="alert" className="w-full max-w-[400px] rounded-xl border border-border bg-surface p-8 text-center shadow-overlay">
            <h1 className="text-[20px] font-bold text-text">{t("errors.wrongTitle")}</h1>
            <p className="mt-1.5 text-[14px] leading-[21px] text-text2">{t("errors.globalBody")}</p>
            <div className="mt-6 flex justify-center gap-2">
              <button type="button" onClick={reset} className="inline-flex h-10 items-center rounded-md bg-brand px-5 text-[14px] font-semibold text-on-brand hover:bg-brand-hover">{t("common.retry")}</button>
              {/* A full page load on purpose: the app's own navigation may be what broke */}
              <a href="/" className="inline-flex h-10 items-center rounded-md px-5 text-[14px] font-semibold text-text hover:bg-hover">{t("common.goHome")}</a>
            </div>
            {error.digest && <p className="mt-5 text-[12px] text-muted">{t("errors.globalCode")} <span className="font-mono select-all">{error.digest}</span></p>}
          </div>
        </main>
      </body>
    </html>
  );
}
