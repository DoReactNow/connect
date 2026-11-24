"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setMyStatusAction } from "@/app/(app)/chat/actions";
import { fieldBase } from "./ui";

const EXPIRY = [
  [60, "1 hour"],
  [240, "4 hours"],
  [60 * 24, "Today"],
  [60 * 24 * 7, "This week"],
  [0, "Don’t clear"],
] as const;

export function StatusMenu({ current }: { current: { status: string; text: string | null; emoji: string | null } }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [text, setText] = useState(current.text ?? "");
  const [emoji, setEmoji] = useState(current.emoji ?? "💬");
  const [exp, setExp] = useState<number>(60 * 24);
  const save = (status: "available" | "away" | "dnd", custom?: { text: string | null }) =>
    start(async () => {
      await setMyStatusAction({ status, text: custom ? custom.text : current.text, emoji: custom ? emoji : current.emoji, expiresInMinutes: custom ? exp || null : undefined });
      router.refresh();
    });
  const opt = (s: "available" | "away" | "dnd", label: string, dot: string) => (
    <button type="button" disabled={pending} onClick={() => save(s)} className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-hover ${current.status === s ? "bg-tint font-semibold" : ""}`}>
      <span className={`h-2.5 w-2.5 rounded-full ${dot}`} />
      {label}
    </button>
  );
  return (
    <div className="flex flex-col gap-1">
      <div className="text-[12px] font-semibold text-muted">Status</div>
      {opt("available", "Available", "bg-online")}
      {opt("away", "Away", "bg-away")}
      {opt("dnd", "Do not disturb", "bg-busy")}
      <form
        className="mt-1 flex flex-col gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          save((current.status as "available" | "away" | "dnd") ?? "available", { text: text.trim() || null });
        }}
      >
        <div className="flex gap-1">
          <input aria-label="Status emoji" value={emoji} onChange={(e) => setEmoji(e.target.value.slice(0, 4))} className={`${fieldBase} h-8 w-12 text-center`} />
          <input aria-label="Custom status" value={text} onChange={(e) => setText(e.target.value)} placeholder="What are you up to?" className={`${fieldBase} h-8 flex-1 text-[13px]`} />
        </div>
        <div className="flex items-center gap-1">
          <select aria-label="Clear after" value={exp} onChange={(e) => setExp(Number(e.target.value))} className={`${fieldBase} h-8 flex-1 text-[12px]`}>
            {EXPIRY.map(([m, l]) => <option key={m} value={m}>Clear: {l}</option>)}
          </select>
          <button type="submit" disabled={pending} className="rounded-md bg-brand px-2 py-1 text-[12px] font-semibold text-on-brand">Set</button>
          {current.text && <button type="button" disabled={pending} onClick={() => { setText(""); save((current.status as "available") ?? "available", { text: null }); }} className="rounded-md px-2 py-1 text-[12px] text-text2 hover:bg-hover">Clear</button>}
        </div>
      </form>
    </div>
  );
}
