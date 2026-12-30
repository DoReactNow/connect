"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useT } from "@/lib/i18n/client";
import { Icon } from "../icons";

type Main = "texts" | "timeline";

/**
 * The lead window under its header (redesigned 2026-12-30): the text chat and the timeline are tabs on the left, the
 * details and "Update response" stay in their own column on the right. Where the window is narrow (small laptop, phone)
 * the details become a tab too. Everything stays mounted, so a half-written text or note survives switching tabs.
 */
export function LeadBody({ call, texts, timeline, details, update, needsYou }: { call: ReactNode; texts: ReactNode; timeline: ReactNode; details: ReactNode; update: ReactNode; needsYou: boolean }) {
  const t = useT();
  const hasTexts = Boolean(texts);
  const [picked, setPicked] = useState<Main>("texts");
  const main: Main = hasTexts ? picked : "timeline";
  // Narrow only: is the Details tab open? A customer waiting for a person opens on the texts.
  const [onDetails, setOnDetails] = useState(!(hasTexts && needsYou));
  const [wide, setWide] = useState(true); // only for screen readers; the layout itself is CSS, so nothing jumps
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWide(e!.contentRect.width >= 740));
    if (box.current) ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const open = (m: Main) => {
    setPicked(m);
    setOnDetails(false);
  };
  const tab = "-mb-px inline-flex h-11 items-center gap-1.5 whitespace-nowrap border-b-2 text-[14px] font-semibold";
  const on = "border-brand text-brand-text";
  const off = "border-transparent text-text2 hover:text-text";
  // A main tab that is open behind "Details" is only marked where both are on screen (wide)
  const mainTab = (m: Main) => (main !== m ? off : onDetails ? "border-transparent text-text2 hover:text-text @min-[740px]:border-brand @min-[740px]:text-brand-text" : on);
  const tabProps = (m: Main) => ({ type: "button" as const, role: "tab", id: `lead-tab-${m}`, "aria-controls": `lead-${m}`, "aria-selected": main === m && (wide || !onDetails), onClick: () => open(m) });
  return (
    <div ref={box} className="@container flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col @min-[740px]:flex-row">
        <div className={`flex min-w-0 flex-col @min-[740px]:min-h-0 @min-[740px]:flex-1 ${onDetails ? "flex-none" : "min-h-0 flex-1"}`}>
          {call && <div className="px-5 pt-3">{call}</div>}
          <div role="tablist" aria-label={t("leads.tabs.label")} className="flex flex-none gap-5 border-b border-border px-5">
            {hasTexts && (
              <button {...tabProps("texts")} className={`${tab} ${mainTab("texts")}`}>
                <Icon name="chat" size={16} />{t("leads.tabs.texts")}
                {needsYou && <span role="img" aria-label={t("leads.tabs.needsYou")} title={t("leads.tabs.needsYou")} className="h-2 w-2 rounded-full bg-warning" />}
              </button>
            )}
            <button type="button" role="tab" id="lead-tab-details" aria-controls="lead-details" aria-selected={!wide && onDetails} onClick={() => setOnDetails(true)} className={`${tab} @min-[740px]:hidden ${onDetails ? on : off}`}>
              <Icon name="file" size={16} />{t("leads.tabs.details")}
            </button>
            <button {...tabProps("timeline")} className={`${tab} ${mainTab("timeline")}`}><Icon name="clock" size={16} />{t("leads.timeline")}</button>
          </div>
          <div className={`min-h-0 flex-1 flex-col @min-[740px]:flex ${onDetails ? "hidden" : "flex"}`}>
            {hasTexts && <div role="tabpanel" id="lead-texts" aria-labelledby="lead-tab-texts" className={`min-h-0 flex-1 flex-col ${main === "texts" ? "flex" : "hidden"}`}>{texts}</div>}
            <div role="tabpanel" id="lead-timeline" aria-labelledby="lead-tab-timeline" className={`min-h-0 flex-1 overflow-y-auto px-5 py-4 ${main === "timeline" ? "" : "hidden"}`}>{timeline}</div>
          </div>
        </div>
        <aside id="lead-details" aria-label={t("leads.tabs.details")} className={`min-h-0 flex-col @min-[740px]:flex @min-[740px]:w-[340px] @min-[740px]:flex-none @min-[740px]:border-l @min-[740px]:border-border @min-[900px]:w-[372px] ${onDetails ? "flex flex-1" : "hidden"}`}>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">{details}</div>
          <div className="flex-none border-t border-border bg-well px-5 pt-3.5 pb-4">{update}</div>
        </aside>
      </div>
    </div>
  );
}
