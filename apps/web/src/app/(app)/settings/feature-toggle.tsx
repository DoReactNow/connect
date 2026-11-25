"use client";

import { useEffect, useState, useTransition } from "react";
import type { FeatureKey } from "@connect/db";
import { Switch } from "@/components/switch";
import { setFeature } from "../actions";

/** Switches an organisation feature on or off. Shows the change at once and puts it back (with a note) if saving fails. */
export function FeatureToggle({ feature, label, on, disabled }: { feature: FeatureKey; label: string; on: boolean; disabled?: boolean }) {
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
        disabled={disabled || pending}
        onChange={(next) => {
          setValue(next);
          setError(null);
          start(async () => {
            try {
              await setFeature(feature, next);
            } catch {
              setValue(!next);
              setError("Couldn’t save — please try again.");
            }
          });
        }}
      />
    </span>
  );
}
