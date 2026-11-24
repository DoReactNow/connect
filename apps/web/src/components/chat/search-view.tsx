"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { ChatMessagePayload } from "@connect/shared";
import { field } from "../ui";
import { Avatar, convTitle, useChat } from "./chat-shell";
import { MessageText } from "./message-text";
import { ago, timeOf } from "./message-item";
import { useTimePrefs } from "@/components/time-prefs";

type FileHit = { id: string; name: string; size: number; conversationId: string; createdAt: string; convName: string | null; convKind: string };

export function SearchView() {
  const router = useRouter();
  const sp = useSearchParams();
  const { conversations, people, names, me } = useChat();
  const { clock } = useTimePrefs();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [res, setRes] = useState<{ messages: ChatMessagePayload[]; files: FileHit[] } | null>(null);
  const [tab, setTab] = useState<"messages" | "files" | "people" | "channels">("messages");
  const filters = { from: sp.get("from") ?? "", in: sp.get("in") ?? "", has: sp.get("has") ?? "", mentions: sp.get("mentions") ?? "" };

  useEffect(() => {
    const p = new URLSearchParams(sp.toString());
    if (!p.get("q") && !p.get("from") && !p.get("mentions") && !p.get("has")) return setRes(null);
    let live = true;
    void fetch(`/api/chat/search?${p.toString()}`, { cache: "no-store" }).then(async (r) => {
      if (r.ok && live) setRes(await r.json());
    });
    return () => { live = false; };
  }, [sp]);

  const set = (patch: Record<string, string>) => {
    const p = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) v ? p.set(k, v) : p.delete(k);
    router.replace(`/chat/search?${p.toString()}`);
  };
  const ql = (sp.get("q") ?? "").toLowerCase();
  const peopleHits = ql ? [...people.values()].filter((p) => (p.name + p.email).toLowerCase().includes(ql)) : [];
  const channelHits = ql ? conversations.filter((c) => (c.kind === "channel" || c.kind === "private") && (c.name ?? "").includes(ql)) : [];
  const convName = (id: string) => {
    const c = conversations.find((x) => x.id === id);
    return c ? (c.kind === "channel" || c.kind === "private" ? `#${c.name}` : convTitle(c, me.id, names)) : "conversation";
  };
  const tabBtn = (t: typeof tab, label: string, n: number) => (
    <button type="button" onClick={() => setTab(t)} className={`border-b-2 px-1 pb-2 text-[13px] font-semibold ${tab === t ? "border-brand text-text" : "border-transparent text-text2"}`}>
      {label} <span className="tnum text-muted">{n}</span>
    </button>
  );
  const sel = "h-8 rounded-md border border-border2 bg-surface px-2 text-[13px]";

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-border bg-surface p-4">
        <form onSubmit={(e) => { e.preventDefault(); set({ q }); }} className="flex gap-2">
          <label htmlFor="sq" className="sr-only">Search</label>
          <input id="sq" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search messages, files, people, channels" className={`${field} h-10 text-[14px]`} />
          <button type="button" onClick={() => router.back()} className="rounded-md px-3 text-[13px] font-semibold text-text2 hover:bg-hover">Close</button>
        </form>
        <div className="mt-3 flex flex-wrap gap-2">
          <select aria-label="From" value={filters.from} onChange={(e) => set({ from: e.target.value })} className={sel}>
            <option value="">From: anyone</option>
            {[...people.values()].map((p) => <option key={p.id} value={p.id}>From: {p.name}</option>)}
          </select>
          <select aria-label="In" value={filters.in} onChange={(e) => set({ in: e.target.value })} className={sel}>
            <option value="">In: anywhere</option>
            {conversations.map((c) => <option key={c.id} value={c.id}>In: {convName(c.id)}</option>)}
          </select>
          <label className="flex items-center gap-1 text-[13px]"><input type="checkbox" checked={filters.has === "file"} onChange={(e) => set({ has: e.target.checked ? "file" : "" })} />Has a file</label>
          <label className="flex items-center gap-1 text-[13px]"><input type="checkbox" checked={filters.mentions === "me"} onChange={(e) => set({ mentions: e.target.checked ? "me" : "" })} />Mentions me</label>
        </div>
        <div className="mt-3 flex gap-4">
          {tabBtn("messages", "Messages", res?.messages.length ?? 0)}
          {tabBtn("files", "Files", res?.files.length ?? 0)}
          {tabBtn("people", "People", peopleHits.length)}
          {tabBtn("channels", "Channels", channelHits.length)}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-4">
        {!res && !peopleHits.length ? <p className="p-6 text-center text-[13px] text-muted">Type something and press Enter.</p> : null}
        {tab === "messages" && res && (res.messages.length ? (
          <ul className="flex flex-col gap-2">
            {res.messages.map((m) => (
              <li key={m.id} className="rounded-md border border-border bg-surface p-3">
                <div className="mb-1 flex items-center gap-2 text-[12px] text-muted">
                  <span className="font-semibold text-text2">{convName(m.conversationId)}</span> · {ago(m.createdAt)}
                  <Link href={`/chat/${m.conversationId}?m=${m.id}`} className="ml-auto font-semibold text-brand-text">Jump to message</Link>
                </div>
                <div className="flex gap-2">
                  <Avatar person={people.get(m.authorId ?? "")} size={28} />
                  <div className="min-w-0 text-[14px]">
                    <span className="font-semibold">{names.get(m.authorId ?? "") ?? "Someone"}</span> <span className="text-[12px] text-muted">{timeOf(m.createdAt, clock)}</span>
                    <div className="break-words"><MessageText body={m.body} names={names} me={me.id} /></div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="p-6 text-center text-[13px] text-muted">No messages match. Check the spelling, or try fewer filters.</p>)}
        {tab === "files" && res && (res.files.length ? (
          <ul>{res.files.map((f) => (
            <li key={f.id} className="flex items-center gap-3 border-b border-border py-2 text-[14px]">
              <a href={`/api/chat/files/${f.id}`} target="_blank" rel="noreferrer" className="flex-1 truncate font-semibold text-brand-text">{f.name}</a>
              <span className="text-[12px] text-muted">{convName(f.conversationId)} · {Math.max(1, Math.round(f.size / 1024))} KB</span>
            </li>))}</ul>
        ) : <p className="p-6 text-center text-[13px] text-muted">No files match.</p>)}
        {tab === "people" && (
          <ul>{peopleHits.map((p) => (
            <li key={p.id} className="flex items-center gap-3 border-b border-border py-2 text-[14px]"><Avatar person={p} size={28} /><span className="flex-1">{p.name} <span className="text-[12px] text-muted">{p.email}</span></span></li>
          ))}</ul>
        )}
        {tab === "channels" && (
          <ul>{channelHits.map((c) => (
            <li key={c.id}><Link href={`/chat/${c.id}`} className="block border-b border-border py-2 text-[14px] font-semibold hover:text-brand-text">#{c.name}</Link></li>
          ))}</ul>
        )}
      </div>
    </div>
  );
}
