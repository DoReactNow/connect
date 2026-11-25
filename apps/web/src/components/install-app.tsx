"use client";

import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n/client";

type Prompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/** "Install Connect" — opens Connect in its own window with an icon in the dock/taskbar. */
export function InstallApp() {
  const t = useT();
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    setInstalled(window.matchMedia("(display-mode: standalone)").matches);
    const on = (e: Event) => {
      e.preventDefault();
      setPrompt(e as Prompt);
    };
    window.addEventListener("beforeinstallprompt", on);
    window.addEventListener("appinstalled", () => setInstalled(true));
    return () => window.removeEventListener("beforeinstallprompt", on);
  }, []);
  if (installed || !prompt) return null;
  return (
    <button
      type="button"
      onClick={async () => {
        await prompt.prompt();
        await prompt.userChoice;
        setPrompt(null);
      }}
      className="mt-3 w-full rounded-md border-t border-border pt-3 text-left text-[14px] font-semibold text-brand-text"
    >
      {t("nav.installOnComputer")}
    </button>
  );
}
