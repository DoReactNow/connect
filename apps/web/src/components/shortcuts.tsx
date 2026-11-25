"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n/client";
import type { TKey } from "@/lib/i18n/core";

const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** Shortcut list shown by ⌘/ (and from Help). Grouped like Slack's. */
/** group / label are i18n keys (palette.shortcuts.*). */
export const SHORTCUTS: { group: TKey; items: { keys: string[]; label: TKey }[] }[] = [
  {
    group: "palette.shortcuts.gMoving",
    items: [
      { keys: ["Mod", "K"], label: "palette.shortcuts.search" },
      { keys: ["Alt", "↑"], label: "palette.shortcuts.prevChat" },
      { keys: ["Alt", "↓"], label: "palette.shortcuts.nextChat" },
      { keys: ["Alt", "Shift", "↑"], label: "palette.shortcuts.prevUnread" },
      { keys: ["Alt", "Shift", "↓"], label: "palette.shortcuts.nextUnread" },
      { keys: ["Mod", "Shift", "A"], label: "palette.shortcuts.allUnread" },
      { keys: ["Mod", "["], label: "palette.shortcuts.back" },
      { keys: ["Mod", "]"], label: "palette.shortcuts.forward" },
      { keys: ["Mod", "Shift", "H"], label: "palette.shortcuts.home" },
      { keys: ["Mod", "Shift", "K"], label: "palette.shortcuts.newMessage" },
    ],
  },
  {
    group: "palette.shortcuts.gChat",
    items: [
      { keys: ["↑"], label: "palette.shortcuts.editLast" },
      { keys: ["Esc"], label: "palette.shortcuts.markRead" },
      { keys: ["Shift", "Enter"], label: "palette.shortcuts.newLine" },
      { keys: ["T"], label: "palette.shortcuts.toTask" },
      { keys: ["Mod", "B"], label: "palette.shortcuts.bold" },
      { keys: ["Mod", "I"], label: "palette.shortcuts.italic" },
    ],
  },
  {
    group: "palette.shortcuts.gYou",
    items: [
      { keys: ["Mod", "Shift", "S"], label: "palette.shortcuts.setStatus" },
      { keys: ["Mod", "Shift", "P"], label: "palette.shortcuts.pause" },
      { keys: ["Mod", "/"], label: "palette.shortcuts.showList" },
    ],
  },
];

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT");
};

/** Chat rows in the sidebar, in the order you see them (chat-shell marks them with data-conv-row / data-unread). */
function chatRows(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>("[data-conv-row]")];
}

/**
 * App-wide keyboard shortcuts (Slack's core set) + the ⌘/ list. Mounted once in the app shell.
 * Single-key shortcuts never fire while typing in a box.
 */
export function Shortcuts() {
  const router = useRouter();
  const t = useT();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const go = (dir: 1 | -1, unreadOnly: boolean) => {
      const rows = chatRows();
      if (!rows.length) return router.push("/chat");
      const here = rows.findIndex((a) => location.pathname === `/chat/${a.dataset.convRow}`);
      const ok = (a: HTMLElement) => !unreadOnly || a.dataset.unread === "true";
      for (let i = 1; i <= rows.length; i++) {
        const a = rows[(here + dir * i + rows.length * 2) % rows.length]!;
        if (ok(a)) {
          a.click();
          a.focus({ preventScroll: true });
          a.scrollIntoView({ block: "nearest" });
          return;
        }
      }
    };
    const key = (e: KeyboardEvent) => {
      const mod = isMac() ? e.metaKey : e.ctrlKey;
      const k = e.key.toLowerCase();
      if (mod && !e.shiftKey && (k === "/" || e.code === "Slash")) {
        e.preventDefault();
        setOpen((o) => !o);
        return;
      }
      if (e.key === "Escape" && open) return setOpen(false);
      if (e.altKey && !mod && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        e.preventDefault();
        go(e.key === "ArrowUp" ? -1 : 1, e.shiftKey);
        return;
      }
      if (mod && e.shiftKey && k === "a") {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent("connect:chat-filter", { detail: "unread" }));
        if (!location.pathname.startsWith("/chat")) router.push("/chat?filter=unread");
        return;
      }
      if (mod && e.shiftKey && k === "h") {
        e.preventDefault();
        router.push("/");
        return;
      }
      if (mod && e.shiftKey && k === "k") {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent("connect:new-message"));
        if (!location.pathname.startsWith("/chat")) router.push("/chat?new=1");
        return;
      }
      if (mod && !e.shiftKey && !typing(e.target) && (e.key === "[" || e.key === "]")) {
        e.preventDefault();
        if (e.key === "[") history.back();
        else history.forward();
      }
    };
    const show = () => setOpen(true);
    window.addEventListener("keydown", key);
    window.addEventListener("connect:shortcuts", show);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("connect:shortcuts", show);
    };
  }, [router, open]);

  if (!open) return null;
  const mac = isMac();
  const label = (k: string) => (k === "Mod" ? (mac ? "⌘" : "Ctrl") : k === "Alt" ? (mac ? "⌥" : "Alt") : k === "Shift" ? (mac ? "⇧" : "Shift") : k);
  const kbd = "inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-md border border-border2 bg-surface px-1.5 text-[11px] font-semibold text-text2";
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 p-4 pt-[10vh]" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div role="dialog" aria-modal="true" aria-label={t("palette.shortcuts.title")} className="flex max-h-[76vh] w-full max-w-[560px] flex-col overflow-hidden rounded-[18px] border border-border bg-surface shadow-overlay dark:bg-raised">
        <div className="flex h-[56px] flex-none items-center justify-between border-b border-border px-5">
          <h2 className="text-[16px] font-bold">{t("palette.shortcuts.title")}</h2>
          <button type="button" onClick={() => setOpen(false)} className="rounded-md px-2 py-1 text-[13px] font-semibold text-text2 hover:bg-hover">{t("palette.shortcuts.close")}</button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
          {SHORTCUTS.map((g) => (
            <section key={g.group} className="mb-4">
              <h3 className="mb-1.5 text-[11px] font-bold tracking-[.05em] text-text2 uppercase">{t(g.group)}</h3>
              <ul>
                {g.items.map((it) => (
                  <li key={it.label} className="flex items-center justify-between gap-4 border-b border-border py-2 last:border-0">
                    <span className="text-[14px]">{t(it.label)}</span>
                    <span className="flex flex-none gap-1">{it.keys.map((k) => <kbd key={k} className={kbd}>{label(k)}</kbd>)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
