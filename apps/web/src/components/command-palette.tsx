"use client";

import { Icon, type IconName } from "./icons";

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
  type Item = { key: string; label: string; hint: string; section: string; icon: IconName | "person"; personId?: string; keys?: string[]; go: () => void | Promise<void> };
  const recent = (): string[] => { try { return JSON.parse(localStorage.getItem("connect.recentSearches") ?? "[]") as string[]; } catch { return []; } };
  const remember = (term: string) => { try { localStorage.setItem("connect.recentSearches", JSON.stringify([term, ...recent().filter((r) => r !== term)].slice(0, 5))); } catch { /* private mode */ } };
  const items = useMemo(() => {
    const ql = q.toLowerCase().replace(/^#/, "");
    const search = (term: string) => { remember(term); router.push(`/search?q=${encodeURIComponent(term)}`); };
    const convItems: Item[] = data.convs
      .filter((c) => c.kind === "channel" || c.kind === "private" || c.kind === "group")
      .map((c) => ({ key: c.id, section: "Jump to", icon: c.kind === "group" ? "users" : "hash", label: c.kind === "group" ? c.name || c.member_ids.filter((u) => u !== meId).map((u) => names.get(u)?.split(" ")[0]).join(", ") : `${c.name}`, hint: c.kind === "private" ? "private channel" : c.kind === "group" ? "group" : "channel", go: () => router.push(`/chat/${c.id}`) }));
    const personItems: Item[] = data.people.filter((p) => p.id !== meId).map((p) => ({ key: p.id, section: "Jump to", icon: "person", personId: p.id, label: p.name, hint: p.email, go: async () => { const r = await openDirectAction([p.id]); if (r.ok) router.push(`/chat/${r.data.id}`); } }));
    const pages: Item[] = [
      { key: "p-home", label: "Home", icon: "home", go: () => router.push("/") },
      { key: "p-chat", label: "Chats", icon: "chat", go: () => router.push("/chat") },
      { key: "p-tasks", label: "My tasks", icon: "tasks", go: () => router.push("/tasks") },
      { key: "p-leads", label: "Leads", icon: "target", go: () => router.push("/leads") },
      { key: "p-activity", label: "Activity", icon: "bell", go: () => router.push("/activity") },
      { key: "p-search", label: "Search everything", icon: "search", go: () => router.push("/search") },
      { key: "p-profile", label: "My profile", icon: "settings", go: () => router.push("/settings/profile") },
      { key: "p-notif", label: "Notification settings", icon: "bell", go: () => router.push("/settings/notifications") },
    ].map((x) => ({ ...x, section: "Go to", hint: "page" }) as Item);
    const actions: Item[] = [
      { key: "a-task", label: "Create task", icon: "newtask", hint: "", section: "Actions", go: () => router.push("/tasks?new=1") },
      { key: "a-msg", label: "New message", icon: "compose", hint: "", section: "Actions", go: () => router.push("/chat") },
      { key: "a-status", label: "Set status", icon: "smile", hint: "", section: "Actions", go: () => router.push("/settings/profile") },
    ];
    const matches = (i: Item) => !ql || i.label.toLowerCase().includes(ql) || i.hint.toLowerCase().includes(ql);
    const out: Item[] = [];
    if (!q.trim()) out.push(...recent().map((r) => ({ key: `r-${r}`, section: "Recent searches", icon: "clock", label: r, hint: "", go: () => search(r) }) as Item));
    const tk = q.trim().match(/^([A-Za-z]{1,6})-(\d+)$/);
    if (tk) out.push({ key: "task", section: "Jump to", icon: "tasks", label: `Open task ${q.trim().toUpperCase()}`, hint: "task", go: () => router.push(`/tasks?t=${q.trim().toUpperCase()}`) });
    out.push(...[...personItems, ...convItems].filter(matches).slice(0, q ? 8 : 4));
    out.push(...pages.filter(matches).slice(0, q ? 4 : 0));
    out.push(...actions.filter(matches));
    if (q.trim()) out.push({ key: "search", section: "Search", icon: "search", label: `See all results for “${q.trim()}”`, hint: "messages, people, tasks…", go: () => search(q.trim()) });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, data, names, meId, router]);

  if (!open) return null;
  const pick = (i: number) => {
    const it = items[i];
    if (!it) return;
    setOpen(false);
    void it.go();
  };
  const kbd = "inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-md border border-border2 bg-surface px-1.5 font-sans text-[11px] font-semibold text-text2";
  let lastSection = "";
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 p-4 pt-[12vh]" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div role="dialog" aria-modal="true" aria-label="Search or jump to" className="flex max-h-[70vh] w-full max-w-[640px] flex-col overflow-hidden rounded-2xl border border-border bg-raised shadow-overlay">
        <div className="relative flex items-center border-b border-border">
          <Icon name="search" size={18} className="absolute left-4 text-muted" />
          <input
            autoFocus
            value={q}
            onChange={(e) => { setQ(e.target.value); setSel(0); }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(items.length - 1, s + 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
              if (e.key === "Enter") { e.preventDefault(); pick(sel); }
            }}
            placeholder="Search messages, people, channels, or type a command"
            aria-label="Search or jump to"
            className="h-14 w-full bg-transparent pr-16 pl-11 text-[15px] outline-none placeholder:text-muted focus-visible:outline-none"
          />
          <kbd className={`${kbd} absolute right-4`}>Esc</kbd>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto px-2 pt-1 pb-2">
          {items.map((it, i) => {
            const head = it.section !== lastSection ? ((lastSection = it.section), (
              <li key={`h-${it.section}`} className="px-2.5 pt-3 pb-1.5 text-[11px] font-bold tracking-[.05em] text-text2 uppercase">{it.section}</li>
            )) : null;
            return [
              head,
              <li key={it.key}>
                <button type="button" onMouseEnter={() => setSel(i)} onClick={() => pick(i)} className={`flex h-10 w-full items-center gap-2.5 rounded-[10px] px-2.5 text-left text-[14px] ${i === sel ? "bg-tint" : "hover:bg-hover"}`}>
                  {it.icon === "person" ? (
                    <span className="inline-flex h-[22px] w-[22px] items-center justify-center rounded-full bg-tint text-[10px] font-bold text-brand-text">{it.label.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase()}</span>
                  ) : (
                    <Icon name={it.icon} size={17} className="text-muted" />
                  )}
                  <span className="truncate font-semibold text-text">{it.label}</span>
                  {it.hint && it.hint !== "page" && <span className="truncate text-[13px] text-muted">{it.hint}</span>}
                  <span className="ml-auto" />
                </button>
              </li>,
            ];
          })}
          {!items.length && <li className="px-4 py-6 text-center text-[13px] text-muted">Nothing found.</li>}
        </ul>
        <div className="flex items-center gap-4 border-t border-border px-4 py-2.5 text-[12px] text-muted">
          <span className="inline-flex items-center gap-1.5"><kbd className={kbd}>↑</kbd><kbd className={kbd}>↓</kbd>navigate</span>
          <span className="inline-flex items-center gap-1.5"><kbd className={kbd}>↵</kbd>open</span>
          <span className="ml-auto">Type a task number (like ABC-12) to open it</span>
        </div>
      </div>
    </div>
  );
}
