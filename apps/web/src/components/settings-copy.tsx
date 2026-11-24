"use client";

import { useState } from "react";
import { Icon } from "./icons";

/** Copy a value to the clipboard (board: the small Copy button next to a URL). */
export function CopyButton({ value, label, text }: { value: string; label: string; text?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      aria-label={text ? undefined : `Copy ${label}`}
      title={`Copy ${label}`}
      onClick={() => {
        void navigator.clipboard?.writeText(value).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        });
      }}
      className={`inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-md bg-surface font-semibold text-text shadow-[inset_0_0_0_1px_var(--c-border2)] hover:bg-hover ${text ? "px-3 text-[13px]" : "w-9"}`}
    >
      <Icon name={done ? "check" : "copy"} size={15} />
      {text && (done ? "Copied" : text)}
      <span role="status" className="sr-only">{done ? "Copied" : ""}</span>
    </button>
  );
}

/** A read-only value in a well with a Copy button (board: cp(label, value)). */
export function CopyField({ label, value, mono = true }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
      <span className="text-[12px] font-bold text-text2">{label}</span>
      <div className="flex gap-1.5">
        <span className={`flex h-9 min-w-0 flex-1 items-center overflow-hidden rounded-lg border border-border bg-well px-2.5 text-[12px] text-ellipsis whitespace-nowrap ${mono ? "font-mono" : ""}`} title={value}>{value}</span>
        <CopyButton value={value} label={label} />
      </div>
    </div>
  );
}
