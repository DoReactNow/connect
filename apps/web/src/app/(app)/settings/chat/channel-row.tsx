"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Icon } from "@/components/icons";
import { updateConversationAction } from "../../chat/actions";
import { confirmDialog } from "@/components/dialog";

export function ChannelAdminRow({ c }: { c: { id: string; name: string; kind: string; isDefault: boolean; archived: boolean; members: number } }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (input: Parameters<typeof updateConversationAction>[1]) =>
    start(async () => {
      const r = await updateConversationAction(c.id, input);
      if (!r.ok) setError(r.error);
      else router.refresh();
    });
  return (
    <li className="flex flex-wrap items-center gap-3 border-t border-border px-4 py-2.5 text-[14px]">
      <Link href={`/chat/${c.id}`} className={`inline-flex min-w-[140px] items-center gap-1 font-semibold hover:text-brand-text ${c.archived ? "text-muted line-through" : ""}`}>{c.kind === "private" ? <Icon name="lock" size={13} aria-label="Private" /> : "#"}{c.name}</Link>
      <span className="text-[12px] text-muted">{c.members} members</span>
      {c.kind === "channel" && !c.archived && (
        <label className="ml-auto flex items-center gap-1.5 text-[13px]">
          <input type="checkbox" disabled={pending} checked={c.isDefault} onChange={(e) => run({ isDefault: e.target.checked })} className="h-4 w-4 accent-[var(--c-brand)]" />
          Default
        </label>
      )}
      <button type="button" disabled={pending} onClick={async () => { if (await confirmDialog(c.archived ? { title: `Unarchive #${c.name}?`, confirmLabel: "Unarchive" } : { title: `Archive #${c.name}?`, body: "People can still read it, but nobody can post.", confirmLabel: "Archive", danger: true })) run({ archived: !c.archived }); }} className={`text-[13px] font-semibold ${c.kind !== "channel" || c.archived ? "ml-auto" : ""} ${c.archived ? "text-brand-text" : "text-danger"}`}>
        {c.archived ? "Unarchive" : "Archive"}
      </button>
      {error && <span className="w-full text-[12px] text-danger">{error}</span>}
    </li>
  );
}
