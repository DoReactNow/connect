"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createChannelAction, openDirectAction } from "@/app/(app)/chat/actions";
import { Modal } from "../modal";
import { btn, field } from "../ui";
import { Avatar, useChat } from "./chat-shell";

export function PeoplePicker({ selected, onChange, exclude = [] }: { selected: string[]; onChange: (ids: string[]) => void; exclude?: string[] }) {
  const { people } = useChat();
  const [q, setQ] = useState("");
  const list = [...people.values()].filter((p) => !exclude.includes(p.id) && (p.name + p.email).toLowerCase().includes(q.toLowerCase()));
  return (
    <div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people" className={`${field} h-9 text-[14px]`} aria-label="Search people" />
      <ul className="mt-2 max-h-[240px] overflow-y-auto rounded-md border border-border">
        {list.map((p) => {
          const on = selected.includes(p.id);
          return (
            <li key={p.id}>
              <button type="button" onClick={() => onChange(on ? selected.filter((x) => x !== p.id) : [...selected, p.id])} className={`flex w-full items-center gap-2 px-3 py-2 text-left text-[14px] hover:bg-hover ${on ? "bg-tint" : ""}`}>
                <Avatar person={p} size={24} />
                <span className="flex-1 truncate">{p.name}<span className="ml-1 text-[12px] text-muted">{p.email}</span></span>
                {on && <span className="text-brand-text">✓</span>}
              </button>
            </li>
          );
        })}
        {!list.length && <li className="px-3 py-3 text-[13px] text-muted">Nobody found.</li>}
      </ul>
    </div>
  );
}

export function NewConversationDialog({ mode, onClose }: { mode: "channel" | "dm"; onClose: () => void }) {
  const router = useRouter();
  const { me, refresh } = useChat();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [topic, setTopic] = useState("");
  const [priv, setPriv] = useState(false);

  const go = (r: { ok: true; data: { id: string } } | { ok: false; error: string }) => {
    if (!r.ok) return setError(r.error);
    onClose();
    void refresh();
    router.push(`/chat/${r.data.id}`);
  };

  return (
    <Modal title={mode === "dm" ? "New message" : "New channel"} onClose={onClose}>
      {mode === "dm" ? (
        <div className="flex flex-col gap-3">
          <p className="text-[13px] text-text2">Pick one person for a direct message, or up to 8 for a group.</p>
          <PeoplePicker selected={selected} onChange={setSelected} exclude={[me.id]} />
          <button type="button" disabled={pending || !selected.length} onClick={() => start(async () => go(await openDirectAction(selected)))} className={`${btn.primary} h-10 text-sm`}>
            {selected.length > 1 ? `Start group (${selected.length + 1} people)` : "Open conversation"}
          </button>
        </div>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => go(await createChannelAction({ name, kind: priv ? "private" : "channel", topic, memberIds: selected })));
          }}
        >
          <label className="text-[13px] font-semibold" htmlFor="ch-name">Name</label>
          <input id="ch-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. sales-night-shift" className={`${field} h-10 text-[14px]`} />
          <label className="text-[13px] font-semibold" htmlFor="ch-topic">Topic (optional)</label>
          <input id="ch-topic" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="What is this channel about?" className={`${field} h-10 text-[14px]`} />
          <label className="flex items-center gap-2 text-[14px]">
            <input type="checkbox" checked={priv} onChange={(e) => setPriv(e.target.checked)} className="h-4 w-4 accent-[var(--c-brand)]" />
            Private — only people you add can see it
          </label>
          <div className="text-[13px] font-semibold">Add people (optional)</div>
          <PeoplePicker selected={selected} onChange={setSelected} exclude={[me.id]} />
          <button type="submit" disabled={pending || !name.trim()} className={`${btn.primary} h-10 text-sm`}>{pending ? "Creating…" : "Create channel"}</button>
        </form>
      )}
      {error && <p role="alert" className="mt-3 text-[13px] text-danger">{error}</p>}
    </Modal>
  );
}
