"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { openDirectAction } from "@/app/(app)/chat/actions";

type Conv = { id: string; kind: string; name: string | null; member_ids: string[] };
type Person = { id: string; name: string; email: string };

/** ⌘K / Ctrl+K anywhere: jump to a channel or person, or search messages. */
export function CommandPalette({ meId }: { meId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const [data, setData] = useState<{ convs: Conv[]; people: Person[] }>({ convs: [], people: [] });

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
      if (e.key === "Escape") setOpen(false);
    };
    const ev = () => setOpen(true);
    window.addEventListener("keydown", key);
    window.addEventListener("connect:palette", ev);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("connect:palette", ev);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    setQ("");
    setSel(0);
    void Promise.all([fetch("/api/chat/conversations").then((r) => (r.ok ? r.json() : { conversations: [] })), fetch("/api/chat/directory").then((r) => (r.ok ? r.json() : { people: [] }))]).then(([c, d]) =>
      setData({ convs: c.conversations ?? [], people: d.people ?? [] }),
    );
  }, [open]);

  const names = useMemo(() => new Map(data.people.map((p) => [p.id, p.name])), [data.people]);
  const items = useMemo(() => {
    const ql = q.toLowerCase().replace(/^#/, "");
    const convItems = data.convs
      .filter((c) => c.kind === "channel" || c.kind === "private" || c.kind === "group")
      .map((c) => ({ key: c.id, label: c.kind === "group" ? c.name || c.member_ids.filter((u) => u !== meId).map((u) => names.get(u)?.split(" ")[0]).join(", ") : `#${c.name}`, hint: c.kind === "private" ? "private channel" : c.kind === "group" ? "group" : "channel", go: () => router.push(`/chat/${c.id}`) }));
    const personItems = data.people.filter((p) => p.id !== meId).map((p) => ({ key: p.id, label: p.name, hint: p.email, go: async () => { const r = await openDirectAction([p.id]); if (r.ok) router.push(`/chat/${r.data.id}`); } }));
    const pages = [
      { key: "p-chat", label: "Chat", hint: "page", go: () => router.push("/chat") },
      { key: "p-tasks", label: "My tasks", hint: "page", go: () => router.push("/tasks") },
      { key: "p-leads", label: "Leads", hint: "page", go: () => router.push("/leads") },
      { key: "p-activity", label: "Activity", hint: "page", go: () => router.push("/activity") },
      { key: "p-search", label: "Search everything", hint: "page", go: () => router.push("/search") },
      { key: "p-profile", label: "My profile", hint: "page", go: () => router.push("/settings/profile") },
      { key: "p-notif", label: "Notification settings", hint: "page", go: () => router.push("/settings/notifications") },
    ];
    const all = [...convItems, ...personItems, ...pages].filter((i) => !ql || i.label.toLowerCase().includes(ql) || i.hint.toLowerCase().includes(ql)).slice(0, 8);
    const tk = q.trim().match(/^([A-Za-z]{1,6})-(\d+)$/);
    if (tk) all.unshift({ key: "task", label: `Open task ${q.trim().toUpperCase()}`, hint: "task", go: () => router.push(`/tasks?t=${q.trim().toUpperCase()}`) });
    if (q.trim()) all.push({ key: "search", label: `See all results for “${q.trim()}”`, hint: "messages, people, tasks…", go: () => router.push(`/search?q=${encodeURIComponent(q.trim())}`) });
    return all;
  }, [q, data, names, meId, router]);

  if (!open) return null;
  const pick = (i: number) => {
    const it = items[i];
    if (!it) return;
    setOpen(false);
    void it.go();
  };
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 p-4 pt-[12vh]" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div role="dialog" aria-modal="true" aria-label="Search or jump to" className="w-full max-w-lg overflow-hidden rounded-xl border border-border bg-raised shadow-overlay">
        <input
          autoFocus
          value={q}
          onChange={(e) => { setQ(e.target.value); setSel(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(items.length - 1, s + 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
            if (e.key === "Enter") { e.preventDefault(); pick(sel); }
          }}
          placeholder="Jump to a channel or person, or search messages…"
          aria-label="Search or jump to"
          className="h-12 w-full border-b border-border bg-transparent px-4 text-[15px] outline-none"
        />
        <ul className="max-h-[50vh] overflow-y-auto py-1">
          {items.map((it, i) => (
            <li key={it.key}>
              <button type="button" onMouseEnter={() => setSel(i)} onClick={() => pick(i)} className={`flex w-full items-center justify-between px-4 py-2 text-left text-[14px] ${i === sel ? "bg-tint" : ""}`}>
                <span className="truncate">{it.label}</span>
                <span className="ml-3 shrink-0 text-[12px] text-muted">{it.hint}</span>
              </button>
            </li>
          ))}
          {!items.length && <li className="px-4 py-3 text-[13px] text-muted">Nothing found.</li>}
        </ul>
      </div>
    </div>
  );
}
