"use client";

import { useEffect } from "react";

/** Registers the service worker on every page (needed for desktop notifications and "Install Connect"). */
export function RegisterSW() {
  useEffect(() => {
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return null;
}
