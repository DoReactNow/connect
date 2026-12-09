"use client";

import { Icon, type IconName } from "./icons";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import type { PresenceState } from "@connect/shared";
import { openDirectAction, setMyStatusAction } from "@/app/(app)/chat/actions";
import { useRealtime } from "./realtime-provider";
import { Avatar } from "./chat/chat-shell";
import { saveLanguage } from "@/app/(app)/settings/appearance-actions";
import { useLang, useT } from "@/lib/i18n/client";

type Conv = { id: string; kind: string; name: string | null; member_ids: string[]; unread: number; mentions: number; muted: boolean };
type Person = { id: string; name: string; email: string; role?: string };
type Status = { status: string; text: string | null; emoji: string | null };

const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/**
 * ⌘K / Ctrl+K anywhere (design p2.py → palette): recent searches, jump to people (with presence) and channels
 * (with unread counts), actions with their shortcuts — Set status ⌘⇧S, Pause notifications ⌘⇧P. ">" shows
 * commands only; Shift+Enter opens all results.
 */
/** `tasks`: the person has "Use tasks" (Settings → Roles) — otherwise no task pages, actions or task jumps. */
export function CommandPalette({ meId, tasks = true }: { meId: string; tasks?: boolean }) {
  const router = useRouter();
  const t = useT();
  const lang = useLang();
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
    setToast(paused ? t("palette.notifsBack") : t("palette.notifsPaused"));
    setTimeout(() => setToast(null), 3500);
    router.refresh();
  };
  // Settings → Appearance → Language, from the palette (R2-11). Language names are shown in their own script.
  const LANG_NAME = { en: "English", hi: "हिन्दी" } as const;
  const nextLang = lang === "hi" ? "en" : "hi";
  const switchLanguage = async () => {
    const r = await saveLanguage(nextLang);
    if (!r.ok) return setToast(r.error);
    setToast(t("palette.languageSwitched", { next: LANG_NAME[nextLang] }));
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
        // Set status: opens the account menu (where the status choices are) — components/user-menu.tsx
        window.dispatchEvent(new CustomEvent("connect:set-status"));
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
  type Item = { key: string; label: string; hint: string; terms?: string; section: string; icon: IconName | "person" | "channel"; personId?: string; keys?: string[]; right?: string; command?: boolean; go: () => void | Promise<void> };
  const recent = (): string[] => { try { return JSON.parse(localStorage.getItem("connect.recentSearches") ?? "[]") as string[]; } catch { return []; } };
  const remember = (term: string) => { try { localStorage.setItem("connect.recentSearches", JSON.stringify([term, ...recent().filter((r) => r !== term)].slice(0, 5))); } catch { /* private mode */ } };
  const search = (term: string) => { remember(term); router.push(`/search?q=${encodeURIComponent(term)}`); };
  const commandMode = q.startsWith(">");
  const query = commandMode ? q.slice(1).trim() : q.trim();
  const unreadHint = (c: Pick<Conv, "unread" | "mentions" | "muted">) => (c.mentions ? t("palette.mentions", { count: c.mentions }) : c.unread && !c.muted ? t("palette.unread", { count: c.unread }) : "");
  const items = useMemo(() => {
    const ql = query.toLowerCase().replace(/^#/, "");
    const convItems: Item[] = data.convs
      .filter((c) => c.kind === "channel" || c.kind === "private" || c.kind === "group")
      .map((c) => ({ key: c.id, section: t("palette.secJump"), icon: c.kind === "group" ? "users" : "channel", label: c.kind === "group" ? c.name || c.member_ids.filter((u) => u !== meId).map((u) => names.get(u)?.split(" ")[0]).join(", ") : `${c.name}`, hint: c.kind === "private" ? t("palette.privateChannel") : c.kind === "group" ? t("palette.group") : "", right: unreadHint(c), go: () => router.push(`/chat/${c.id}`) }));
    const personItems: Item[] = data.people.filter((p) => p.id !== meId).map((p) => {
      const dm = data.convs.find((c) => c.kind === "dm" && c.member_ids.includes(p.id) && c.member_ids.length <= 2);
      return { key: p.id, section: t("palette.secJump"), icon: "person", personId: p.id, label: p.name, hint: data.statuses[p.id]?.text ? `${data.statuses[p.id]!.emoji ?? ""} ${data.statuses[p.id]!.text}` : p.email, right: dm ? unreadHint(dm) : "", go: async () => { const r = await openDirectAction([p.id]); if (r.ok) router.push(`/chat/${r.data.id}`); } };
    });
    // Unread first when nothing is typed
    const byUnread = (a: Item, b: Item) => (b.right ? 1 : 0) - (a.right ? 1 : 0);
    const pages: Item[] = [
      { key: "p-home", label: t("palette.home"), icon: "home", go: () => router.push("/") },
      { key: "p-chat", label: t("palette.chats"), icon: "chat", go: () => router.push("/chat") },
      ...(tasks ? [{ key: "p-tasks", label: t("palette.myTasks"), icon: "tasks" as const, go: () => router.push("/tasks") }] : []),
      { key: "p-leads", label: t("palette.leads"), icon: "target", go: () => router.push("/leads") },
      { key: "p-activity", label: t("palette.activity"), icon: "bell", go: () => router.push("/activity") },
      { key: "p-search", label: t("palette.searchEverything"), icon: "search", go: () => router.push("/search") },
      { key: "p-profile", label: t("palette.myProfile"), icon: "settings", go: () => router.push("/settings/profile") },
      { key: "p-notif", label: t("palette.notificationSettings"), icon: "bell", go: () => router.push("/settings/notifications") },
    ].map((x) => ({ ...x, section: t("palette.secGo"), hint: "", command: true }) as Item);
    const paused = myStatus === "dnd";
    const actions: Item[] = [
      ...(tasks ? [{ key: "a-task", label: t("palette.createTask"), icon: "newtask", hint: "", section: t("palette.secActions"), command: true, go: () => router.push("/tasks?new=1") } as Item] : []),
      { key: "a-msg", label: t("palette.newMessage"), icon: "compose", hint: "", section: t("palette.secActions"), command: true, go: () => router.push("/chat") },
      { key: "a-status", label: t("palette.setStatus"), icon: "smile", hint: "", section: t("palette.secActions"), command: true, keys: [mod, "⇧", "S"], go: () => router.push("/settings/profile#status") },
      { key: "a-keys", label: t("palette.keyboardShortcuts"), icon: "info", hint: "", section: t("palette.secActions"), command: true, keys: [mod, "/"], go: () => void window.dispatchEvent(new CustomEvent("connect:shortcuts")) },
      { key: "a-pause", label: paused ? t("palette.resume") : t("palette.pause"), icon: "pause", hint: paused ? t("palette.onDnd") : t("palette.setsDnd"), section: t("palette.secActions"), command: true, keys: [mod, "⇧", "P"], go: () => togglePause() },
      // Findable as "language", "hindi", "english", "भाषा" in either language (the extra words are in `terms`)
      { key: "a-lang", label: t("palette.changeLanguage"), icon: "globe", hint: t("palette.languageHint", { current: LANG_NAME[lang], next: LANG_NAME[nextLang] }), terms: "change language hindi english भाषा हिन्दी हिंदी", section: t("palette.secActions"), command: true, go: () => switchLanguage() },
    ];
    const matches = (i: Item) => !ql || i.label.toLowerCase().includes(ql) || i.hint.toLowerCase().includes(ql) || Boolean(i.terms?.includes(ql));
    const out: Item[] = [];
    if (commandMode) {
      out.push(...actions.filter(matches), ...pages.filter(matches));
      return out;
    }
    if (!query) out.push(...recent().map((r) => ({ key: `r-${r}`, section: t("palette.secRecent"), icon: "clock", label: r, hint: "", go: () => search(r) }) as Item));
    const tk = query.match(/^([A-Za-z]{1,6})-(\d+)$/);
    if (tk && tasks) out.push({ key: "task", section: t("palette.secJump"), icon: "tasks", label: t("palette.openTask", { key: query.toUpperCase() }), hint: t("palette.task"), go: () => router.push(`/tasks?t=${query.toUpperCase()}`) });
    const jump = [...personItems, ...convItems].filter(matches);
    out.push(...(query ? jump.slice(0, 8) : jump.sort(byUnread).slice(0, 5)));
    out.push(...pages.filter(matches).slice(0, query ? 4 : 0));
    out.push(...actions.filter(matches));
    const lr = live && live.q === query ? live.r : null;
    if (lr) {
      for (const m of lr.messages)
        out.push({ key: `m-${m.id}`, section: t("palette.secMessages"), icon: "chat", label: m.author, hint: m.text, go: () => router.push(`/chat/${m.conversationId}?m=${m.id}`) });
      for (const tk of lr.tasks) out.push({ key: `t-${tk.id}`, section: t("palette.secTasks"), icon: "tasks", label: tk.title, hint: tk.key, go: () => router.push(`/tasks?t=${tk.key}`) });
      for (const l of lr.leads) out.push({ key: `l-${l.id}`, section: t("palette.secLeads"), icon: "target", label: l.label, hint: l.summary, go: () => router.push(l.url) });
    }
    if (query) out.push({ key: "search", section: t("palette.secSearch"), icon: "search", label: t("palette.seeAllFor", { q: query }), hint: t("palette.seeAllHint"), go: () => search(query) });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, data, names, meId, router, myStatus, live, t, lang, tasks]);

  if (!open) return toast ? <div role="status" className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-text px-4 py-2.5 text-[13px] font-semibold text-surface shadow-overlay">{toast}</div> : null;
  const pick = (i: number) => {
    const it = items[i];
    if (!it) return;
    setOpen(false);
    void it.go();
  };
  const kbd = "inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-md border border-border2 bg-surface px-1.5 font-sans text-[11px] font-semibold text-text2";
  const presenceOf = (id: string): PresenceState | "dnd" | "busy" => { const s = data.statuses[id]?.status; return s === "dnd" ? "dnd" : s === "busy" ? "busy" : (presence[id] ?? "offline"); };
  let lastSection = "";
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 p-4 pt-[12vh]" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div role="dialog" aria-modal="true" aria-label={t("palette.dialog")} className="flex max-h-[70vh] w-full max-w-[640px] flex-col overflow-hidden rounded-[18px] border border-border bg-surface shadow-overlay dark:bg-raised">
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
            placeholder={t("palette.placeholder")}
            aria-label={t("common.search")}
            className="h-full w-full bg-transparent pr-16 pl-[50px] text-[16px] outline-none placeholder:text-muted focus-visible:outline-none"
          />
          <kbd className={`${kbd} absolute right-[18px]`}>Esc</kbd>
        </div>
        <ul role="listbox" aria-label={t("palette.suggestions")} className="min-h-0 flex-1 overflow-y-auto px-2 pt-1.5 pb-2">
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
          {!items.length && <li className="px-4 py-6 text-center text-[13px] text-muted">{t("palette.nothingFound")}</li>}
        </ul>
        <div className="flex flex-none flex-wrap items-center gap-x-4 gap-y-1 border-t border-border bg-well px-[18px] py-2.5 text-[12px] text-text2">
          <span className="inline-flex items-center gap-1"><kbd className={kbd}>↑</kbd><kbd className={kbd}>↓</kbd> {t("palette.navigate")}</span>
          <span className="inline-flex items-center gap-1"><kbd className={kbd}>↵</kbd> {t("palette.open")}</span>
          <span className="inline-flex items-center gap-1"><kbd className={kbd}>⇧</kbd><kbd className={kbd}>↵</kbd> {t("palette.allResults")}</span>
          <span className="flex-1" />
          <span>{t("palette.typeFor")} <strong className="font-bold text-text">&gt;</strong> {t("palette.forCommands")}</span>
        </div>
      </div>
    </div>
  );
}
