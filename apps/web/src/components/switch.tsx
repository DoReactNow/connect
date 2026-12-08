"use client";

import { useRouter } from "next/navigation";
import { toast } from "@/components/toast";
import { useEffect, useState, useTransition } from "react";
import { confirmDialog, splitQuestion } from "./dialog";
import { tNow } from "@/lib/i18n/client";

type Result = { ok: boolean; message?: string; error?: string };

/** The on/off switch from the design boards (toggle(), 36×20 pill). Controlled; use SaveSwitch to save on change. */
export function Switch({ checked, onChange, label, disabled, title }: { checked: boolean; onChange?: (next: boolean) => void; label: string; disabled?: boolean; title?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={title}
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
      className={`relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${checked ? "bg-brand" : "bg-border2"}`}
    >
      <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-on-brand shadow-sm transition-all ${checked ? "left-[18px]" : "left-0.5"}`} />
    </button>
  );
}

/**
 * A switch that saves as soon as it's flipped (no Save button). `action` is a server action that gets the new value.
 * Shows the change at once, puts it back if saving fails, and refreshes the page data when it worked.
 */
export function SaveSwitch({ on, action, label, disabled, title, confirmOn, confirmOff }: { on: boolean; action: (next: boolean) => Promise<Result>; label: string; disabled?: boolean; title?: string; confirmOn?: string; confirmOff?: string }) {
  const router = useRouter();
  const [value, setValue] = useState(on);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => setValue(on), [on]);
  return (
    <span className="inline-flex items-center gap-2">
      {error && <span role="alert" className="text-[12px] text-danger">{error}</span>}
      <Switch
        checked={value}
        label={label}
        title={title}
        disabled={disabled || pending}
        onChange={async (next) => {
          const ask = next ? confirmOn : confirmOff;
          if (ask && !(await confirmDialog({ ...splitQuestion(ask), confirmLabel: next ? tNow("settings.form.turnOn") : tNow("settings.form.turnOff") }))) return;
          setValue(next);
          setError(null);
          start(async () => {
            try {
              const r = await action(next);
              if (!r.ok) {
                setValue(!next);
                setError(r.error ?? tNow("settings.form.couldntSave"));
              } else {
                toast(tNow("common.saved"), { tone: "success", duration: 2000 });
                router.refresh();
              }
            } catch (e) {
              setValue(!next);
              setError(e instanceof Error ? e.message : tNow("settings.form.couldntSave"));
            }
          });
        }}
      />
    </span>
  );
}
