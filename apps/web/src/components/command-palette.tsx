"use client";

import { Icon, type IconName } from "./icons";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import type { PresenceState } from "@connect/shared";
import { openDirectAction, setMyStatusAction } from "@/app/(app)/chat/actions";
import { useRealtime } from "./realtime-provider";
import { Avatar } from "./chat/chat-shell";

type Conv = { id: string; kind: string; name: string | null; member_ids: string[]; unread: number; mentions: number; muted: boolean };
type Person = { id: string; name: string; email: string; role?: string };
type Status = { status: string; text: string | null; emoji: string | null };

const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/**
 * ⌘K / Ctrl+K anywhere (design p2.py → palette): recent searches, jump to people (with presence) and channels
 * (with unread counts), actions with their shortcuts — Set status ⌘⇧S, Pause notifications ⌘⇧P. ">" shows
 * commands only; Shift+Enter opens all results.
 */
export function CommandPalette({ meId }: { meId: string }) {
  const router = useRouter();
  const { presence } = useRealtime();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const [data, setData] = useState<{ convs: Conv[]; people: Person[]; statuses: Record<string, Status> }>({ convs: [], people: [], statuses: {} });
  const [, start] = useTransition();
  const [toast, setToast] = useState<string | null>(null);

  const load = () =>
    Promise.all([
      fetch("/api/chat/conversations", { cache: "no-store" }).then((r) => (r.ok ? r.json() : { conversations: [] })),
      fetch("/api/chat/directory", { cache: "no-store" }).then((r) => (r.ok ? r.json() : { people: [], statuses: {} })),
    ]).then(([c, d]) => {
      const next = { convs: c.conversations ?? [], people: d.people ?? [], statuses: d.statuses ?? {} };
      setData(next);
      return next;
    });

  const myStatus = data.statuses[meId]?.status ?? "available";
  const togglePause = async (current?: string) => {
    const paused = (current ?? myStatus) === "dnd";
    await setMyStatusAction({ status: paused ? "available" : "dnd" });
    setToast(paused ? "Notifications are back on" : "Notifications paused — your status is Do not disturb");
    setTimeout(() => setToast(null), 3500);
    router.refresh();
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
      if (mod && e.shiftKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        setOpen(false);
        router.push("/settings/profile");
      }
      if (mod && e.shiftKey && e.key.toLowerCase() === "p") {
        e.preventDefault();
        setOpen(false);
        start(async () => { const d = await load(); await togglePause(d.statuses[meId]?.status ?? "available"); });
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meId]);

  useEffect(() => {
    if (!open) return;
    setQ("");
    setSel(0);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const names = useMemo(() => new Map(data.people.map((p) => [p.id, p.name])), [data.people]);
  // Live results while typing (messages, tasks, leads), like Slack's quick switcher
  type Live = { messages: { id: string; conversationId: string; threadRootId: string | null; author: string; text: string }[]; tasks: { id: string; key: string; title: string; status: string }[]; leads: { id: string; label: string; summary: string; url: string }[] };
  const [live, setLive] = useState<{ q: string; r: Live } | null>(null);
  useEffect(() => {
    const term = q.trim();
    if (!open || term.length < 2 || term.startsWith(">")) return;
    const ctl = new AbortController();
    const t = setTimeout(() => {
      void fetch(`/api/search/quick?q=${encodeURIComponent(term)}`, { signal: ctl.signal, cache: "no-store" })
        .then((r) => (r.ok ? (r.json() as Promise<Live>) : null))
        .then((r) => r && setLive({ q: term, r }))
        .catch(() => {});
    }, 180);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [q, open]);
  const mod = isMac() ? "⌘" : "Ctrl";
  type Item = { key: string; label: string; hint: string; section: string; icon: IconName | "person" | "channel"; personId?: string; keys?: string[]; right?: string; command?: boolean; go: () => void | Promise<void> };
  const recent = (): string[] => { try { return JSON.parse(localStorage.getItem("connect.recentSearches") ?? "[]") as string[]; } catch { return []; } };
  const remember = (term: string) => { try { localStorage.setItem("connect.recentSearches", JSON.stringify([term, ...recent().filter((r) => r !== term)].slice(0, 5))); } catch { /* private mode */ } };
  const search = (term: string) => { remember(term); router.push(`/search?q=${encodeURIComponent(term)}`); };
  const commandMode = q.startsWith(">");
  const query = commandMode ? q.slice(1).trim() : q.trim();
  const unreadHint = (c: Pick<Conv, "unread" | "mentions" | "muted">) => (c.mentions ? `${c.mentions} ${c.mentions === 1 ? "mention" : "mentions"}` : c.unread && !c.muted ? `${c.unread} unread` : "");
  const items = useMemo(() => {
    const ql = query.toLowerCase().replace(/^#/, "");
    const convItems: Item[] = data.convs
      .filter((c) => c.kind === "channel" || c.kind === "private" || c.kind === "group")
      .map((c) => ({ key: c.id, section: "Jump to", icon: c.kind === "group" ? "users" : "channel", label: c.kind === "group" ? c.name || c.member_ids.filter((u) => u !== meId).map((u) => names.get(u)?.split(" ")[0]).join(", ") : `${c.name}`, hint: c.kind === "private" ? "private channel" : c.kind === "group" ? "group" : "", right: unreadHint(c), go: () => router.push(`/chat/${c.id}`) }));
    const personItems: Item[] = data.people.filter((p) => p.id !== meId).map((p) => {
      const dm = data.convs.find((c) => c.kind === "dm" && c.member_ids.includes(p.id) && c.member_ids.length <= 2);
      return { key: p.id, section: "Jump to", icon: "person", personId: p.id, label: p.name, hint: data.statuses[p.id]?.text ? `${data.statuses[p.id]!.emoji ?? ""} ${data.statuses[p.id]!.text}` : p.email, right: dm ? unreadHint(dm) : "", go: async () => { const r = await openDirectAction([p.id]); if (r.ok) router.push(`/chat/${r.data.id}`); } };
    });
    // Unread first when nothing is typed
    const byUnread = (a: Item, b: Item) => (b.right ? 1 : 0) - (a.right ? 1 : 0);
    const pages: Item[] = [
      { key: "p-home", label: "Home", icon: "home", go: () => router.push("/") },
      { key: "p-chat", label: "Chats", icon: "chat", go: () => router.push("/chat") },
      { key: "p-tasks", label: "My tasks", icon: "tasks", go: () => router.push("/tasks") },
      { key: "p-leads", label: "Leads", icon: "target", go: () => router.push("/leads") },
      { key: "p-activity", label: "Activity", icon: "bell", go: () => router.push("/activity") },
      { key: "p-search", label: "Search everything", icon: "search", go: () => router.push("/search") },
      { key: "p-profile", label: "My profile", icon: "settings", go: () => router.push("/settings/profile") },
      { key: "p-notif", label: "Notification settings", icon: "bell", go: () => router.push("/settings/notifications") },
    ].map((x) => ({ ...x, section: "Go to", hint: "", command: true }) as Item);
    const paused = myStatus === "dnd";
    const actions: Item[] = [
      { key: "a-task", label: "Create task", icon: "newtask", hint: "", section: "Actions", command: true, go: () => router.push("/tasks?new=1") },
      { key: "a-msg", label: "New message", icon: "compose", hint: "", section: "Actions", command: true, go: () => router.push("/chat") },
      { key: "a-status", label: "Set status", icon: "smile", hint: "", section: "Actions", command: true, keys: [mod, "⇧", "S"], go: () => router.push("/settings/profile#status") },
      { key: "a-keys", label: "Keyboard shortcuts", icon: "info", hint: "", section: "Actions", command: true, keys: [mod, "/"], go: () => void window.dispatchEvent(new CustomEvent("connect:shortcuts")) },
      { key: "a-pause", label: paused ? "Resume notifications" : "Pause notifications", icon: "pause", hint: paused ? "you’re on Do not disturb" : "sets Do not disturb", section: "Actions", command: true, keys: [mod, "⇧", "P"], go: () => togglePause() },
    ];
    const matches = (i: Item) => !ql || i.label.toLowerCase().includes(ql) || i.hint.toLowerCase().includes(ql);
    const out: Item[] = [];
    if (commandMode) {
      out.push(...actions.filter(matches), ...pages.filter(matches));
      return out;
    }
    if (!query) out.push(...recent().map((r) => ({ key: `r-${r}`, section: "Recent searches", icon: "clock", label: r, hint: "", go: () => search(r) }) as Item));
    const tk = query.match(/^([A-Za-z]{1,6})-(\d+)$/);
    if (tk) out.push({ key: "task", section: "Jump to", icon: "tasks", label: `Open task ${query.toUpperCase()}`, hint: "task", go: () => router.push(`/tasks?t=${query.toUpperCase()}`) });
    const jump = [...personItems, ...convItems].filter(matches);
    out.push(...(query ? jump.slice(0, 8) : jump.sort(byUnread).slice(0, 5)));
    out.push(...pages.filter(matches).slice(0, query ? 4 : 0));
    out.push(...actions.filter(matches));
    const lr = live && live.q === query ? live.r : null;
    if (lr) {
      for (const m of lr.messages)
        out.push({ key: `m-${m.id}`, section: "Messages", icon: "chat", label: m.author, hint: m.text, go: () => router.push(`/chat/${m.conversationId}?m=${m.id}`) });
      for (const t of lr.tasks) out.push({ key: `t-${t.id}`, section: "Tasks", icon: "tasks", label: t.title, hint: t.key, go: () => router.push(`/tasks?t=${t.key}`) });
      for (const l of lr.leads) out.push({ key: `l-${l.id}`, section: "Leads", icon: "target", label: l.label, hint: l.summary, go: () => router.push(l.url) });
    }
    if (query) out.push({ key: "search", section: "Search", icon: "search", label: `See all results for “${query}”`, hint: "messages, people, tasks…", go: () => search(query) });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, data, names, meId, router, myStatus, live]);

  if (!open) return toast ? <div role="status" className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-text px-4 py-2.5 text-[13px] font-semibold text-surface shadow-overlay">{toast}</div> : null;
  const pick = (i: number) => {
    const it = items[i];
    if (!it) return;
    setOpen(false);
    void it.go();
  };
  const kbd = "inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-md border border-border2 bg-surface px-1.5 font-sans text-[11px] font-semibold text-text2";
  const presenceOf = (id: string): PresenceState | "dnd" => (data.statuses[id]?.status === "dnd" ? "dnd" : (presence[id] ?? "offline"));
  let lastSection = "";
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 p-4 pt-[12vh]" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div role="dialog" aria-modal="true" aria-label="Search and command palette" className="flex max-h-[70vh] w-full max-w-[640px] flex-col overflow-hidden rounded-[18px] border border-border bg-surface shadow-overlay dark:bg-raised">
        <div className="relative flex h-[60px] flex-none items-center border-b border-border">
          <Icon name="search" size={20} className="absolute left-[18px] text-text2" />
          <input
            autoFocus
            value={q}
            onChange={(e) => { setQ(e.target.value); setSel(0); }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(items.length - 1, s + 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
              if (e.key === "Enter" && e.shiftKey) { e.preventDefault(); setOpen(false); if (query && !commandMode) search(query); else router.push("/search"); return; }
              if (e.key === "Enter") { e.preventDefault(); pick(sel); }
            }}
            placeholder="Search messages, people, channels, or type a command"
            aria-label="Search"
            className="h-full w-full bg-transparent pr-16 pl-[50px] text-[16px] outline-none placeholder:text-muted focus-visible:outline-none"
          />
          <kbd className={`${kbd} absolute right-[18px]`}>Esc</kbd>
        </div>
        <ul role="listbox" aria-label="Suggestions" className="min-h-0 flex-1 overflow-y-auto px-2 pt-1.5 pb-2">
          {items.map((it, i) => {
            const head = it.section !== lastSection ? ((lastSection = it.section), (
              <li key={`h-${it.section}`} role="presentation" className="px-3 pt-3 pb-1 text-[11px] font-bold tracking-[.05em] text-text2 uppercase">{it.section}</li>
            )) : null;
            return [
              head,
              <li key={it.key} role="option" aria-selected={i === sel}>
                <button type="button" onMouseEnter={() => setSel(i)} onClick={() => pick(i)} className={`flex h-[42px] w-full items-center gap-3 rounded-[10px] px-3 text-left ${i === sel ? "bg-tint" : "hover:bg-hover"}`}>
                  {it.icon === "person" ? (
                    <Avatar person={{ id: it.personId!, name: it.label }} size={28} presence={presenceOf(it.personId!)} />
                  ) : it.icon === "channel" ? (
                    <span className="inline-flex h-7 w-7 flex-none items-center justify-center rounded-lg bg-tint text-brand-text"><Icon name="hash" size={15} strokeWidth={2} /></span>
                  ) : (
                    <span className="inline-flex h-7 w-7 flex-none items-center justify-center rounded-lg bg-hover text-text2"><Icon name={it.icon} size={15} /></span>
                  )}
                  <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-text">
                    {it.label}
                    {it.hint && <span className="ml-2 text-[13px] font-normal text-text2">{it.hint}</span>}
                  </span>
                  {it.right && <span className="tnum text-[12px] font-semibold text-brand-text">{it.right}</span>}
                  {it.keys && <span className="flex gap-1">{it.keys.map((k) => <kbd key={k} className={kbd}>{k}</kbd>)}</span>}
                  {i === sel && !it.keys && !it.right && <span className="text-[12px] font-semibold text-brand-text">↵</span>}
                </button>
              </li>,
            ];
          })}
          {!items.length && <li className="px-4 py-6 text-center text-[13px] text-muted">Nothing found.</li>}
        </ul>
        <div className="flex flex-none flex-wrap items-center gap-x-4 gap-y-1 border-t border-border bg-well px-[18px] py-2.5 text-[12px] text-text2">
          <span className="inline-flex items-center gap-1"><kbd className={kbd}>↑</kbd><kbd className={kbd}>↓</kbd> navigate</span>
          <span className="inline-flex items-center gap-1"><kbd className={kbd}>↵</kbd> open</span>
          <span className="inline-flex items-center gap-1"><kbd className={kbd}>⇧</kbd><kbd className={kbd}>↵</kbd> all results</span>
          <span className="flex-1" />
          <span>Type <strong className="font-bold text-text">&gt;</strong> for commands</span>
        </div>
      </div>
    </div>
  );
}
