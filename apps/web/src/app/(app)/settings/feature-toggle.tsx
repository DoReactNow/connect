"use client";

import { useOptimistic, useTransition } from "react";
import type { FeatureKey } from "@connect/db";
import { setFeature } from "../actions";

export function FeatureToggle({ feature, on, locked }: { feature: FeatureKey; on: boolean; locked?: boolean }) {
  const [optimistic, setOptimistic] = useOptimistic(on);
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={optimistic}
      aria-label={`${feature} ${optimistic ? "on" : "off"}`}
      disabled={locked || pending}
      title={locked ? "Not available yet" : undefined}
      onClick={() =>
        start(async () => {
          setOptimistic(!optimistic);
          await setFeature(feature, !optimistic);
        })
      }
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${optimistic ? "bg-brand" : "bg-border2"}`}
    >
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${optimistic ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}
