"use client";

import { useEffect } from "react";
import { reportClientError, setErrorRelease } from "@/lib/report-error";

/** Mounted once in the root layout: reports uncaught errors and unhandled promise rejections (see lib/report-error). */
export function ErrorReporter({ release }: { release: string }) {
  useEffect(() => {
    setErrorRelease(release);
    const onError = (e: ErrorEvent) => {
      // A failed <img>/<script> load is an Event, not an ErrorEvent with an error — not a crash
      if (!(e instanceof ErrorEvent) || (!e.error && !e.message)) return;
      reportClientError(e.error ?? e.message, e.filename ? { file: e.filename, line: e.lineno, col: e.colno } : undefined);
    };
    const onRejection = (e: PromiseRejectionEvent) => reportClientError(e.reason, { kind: "unhandledrejection" });
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, [release]);
  return null;
}
