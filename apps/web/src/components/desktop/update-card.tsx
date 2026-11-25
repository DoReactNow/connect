"use client";

/** Board DUpdate — desktop app only: "Connect 1.3 is ready" with Restart to update / Later, when an update has downloaded. */
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { Logo } from "@/components/logo";
import { btn } from "@/components/ui";
import { desktop } from "./bridge";
import { useT } from "@/lib/i18n/client";

const KEY = "connect-update-later";

export function UpdateCard() {
  const tr = useT();
  const [version, setVersion] = useState<string | null>(null);

  useEffect(() => {
    const d = desktop();
    if (!d || d.isPopout) return;
    const show = (v: string | null | undefined) => {
      if (!v) return;
      try {
        if (sessionStorage.getItem(KEY) === v) return; // "Later" for this version — the tray still has Restart to update
      } catch {}
      setVersion(v);
    };
    void d.info?.().then((i) => show(i.updateReady)).catch(() => {});
    const off = d.onUpdateReady?.((i) => show(i?.version));
    return () => {
      if (typeof off === "function") off();
    };
  }, []);

  if (!version) return null;
  const later = () => {
    try {
      sessionStorage.setItem(KEY, version);
    } catch {}
    setVersion(null);
  };

  return (
    <div role="alertdialog" aria-labelledby="update-title" aria-describedby="update-body"
      className="fixed bottom-6 left-4 z-40 w-[320px] max-w-[calc(100vw-32px)] rounded-2xl border border-border bg-surface p-4 shadow-overlay md:left-[88px]">
      <div className="flex gap-3">
        <Logo size={40} withName={false} />
        <div className="min-w-0 flex-1">
          <div id="update-title" className="text-[15px] font-bold">{tr("nav.desktop.updateReady", { version })}</div>
          <div id="update-body" className="mt-0.5 text-[13px] leading-[19px] text-text2">{tr("nav.desktop.updateBody")}</div>
        </div>
        <button type="button" aria-label={tr("common.dismiss")} onClick={later} className="-mt-1 -mr-1 inline-flex h-[26px] w-[26px] items-center justify-center rounded-md text-text2 hover:bg-hover hover:text-text">
          <Icon name="x" size={14} />
        </button>
      </div>
      <div className="mt-3.5 flex gap-2">
        <button type="button" onClick={() => desktop()?.restartToUpdate?.()} className={`${btn.primary} h-[34px] flex-1 px-3 text-[13px] whitespace-nowrap`}>{tr("nav.desktop.restartToUpdate")}</button>
        <button type="button" onClick={later} className={`${btn.secondary} h-[34px] px-4 text-[13px] whitespace-nowrap`}>{tr("nav.desktop.later")}</button>
      </div>
      <div className="mt-2.5 text-[12px] text-muted">{tr("nav.desktop.restartTakes")}</div>
    </div>
  );
}
