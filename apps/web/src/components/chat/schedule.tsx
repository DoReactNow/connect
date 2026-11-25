"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { cancelScheduledAction, sendScheduledNowAction, updateScheduledAction } from "@/app/(app)/chat/actions";
import { useTimePrefs } from "@/components/time-prefs";
import { Icon } from "../icons";
import { Modal } from "../modal";
import { btn, fieldBase } from "../ui";
import { confirmDialog } from "../dialog";
import { toast } from "../toast";
import { tNow, useT } from "@/lib/i18n/client";
import { useChat } from "./chat-shell";
import { MessageText, toComposer, toStorage } from "./message-text";
import { useScheduled, type ScheduledItem } from "./extras";

/**
 * Scheduled send (decision R2-1): up to 30 days ahead, 25 waiting per person, text only, in channels, DMs and threads.
 * Times are in the person's own time zone (My profile): the server turns "tomorrow" / "local:…" into a time there.
 */
export const presetLabels = (clock: "12h" | "24h") => {
  const nine = clock === "24h" ? "09:00" : "9:00 AM";
  return [
    ["30m", tNow("message.schedule.in30m")],
    ["tomorrow", tNow("message.schedule.tomorrowAt", { time: nine })],
    ["monday", tNow("message.schedule.mondayAt", { time: nine })],
  ] as const;
};

/** Today + 30 days as min/max for <input type="datetime-local"> (browser time; the server reads it in my profile zone). */
function localRange() {
  const pad = (n: number) => String(n).padStart(2, "0");
  const f = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const now = new Date(Date.now() + 2 * 60_000);
  return { min: f(now), max: f(new Date(Date.now() + 30 * 864e5 - 60_000)) };
}

/** Clock-arrow menu next to Send: presets + a custom date and time. `onPick` gets the server's `when`. */
export function ScheduleMenu({ onPick, onClose, disabledReason }: { onPick: (when: string, label: string) => void; onClose: () => void; disabledReason?: string | null }) {
  const { clock, locale } = useTimePrefs();
  const t = useT();
  const [custom, setCustom] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const range = localRange();
  useEffect(() => {
    const out = (e: MouseEvent) => !box.current?.contains(e.target as Node) && onClose();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", out);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", out);
      document.removeEventListener("keydown", esc);
    };
  }, [onClose]);
  return (
    <div ref={box} role="menu" aria-label={t("message.schedule.title")} className="absolute right-0 bottom-full z-30 mb-1 w-[280px] rounded-xl border border-border bg-raised p-1 shadow-overlay">
      <div className="px-2.5 pt-1.5 pb-1 text-[11px] font-bold tracking-[.04em] text-text2 uppercase">{t("message.schedule.title")}</div>
      {disabledReason ? (
        <p className="px-2.5 pb-2 text-[12px] text-text2">{disabledReason}</p>
      ) : (
        <>
          {presetLabels(clock).map(([k, l]) => (
            <button key={k} type="button" role="menuitem" onClick={() => onPick(k, l)} className="flex h-9 w-full items-center gap-2 rounded-lg px-2.5 text-left text-[13px] font-semibold text-text hover:bg-hover">
              <Icon name="clock" size={14} className="text-muted" />
              {l}
            </button>
          ))}
          <form
            className="flex items-center gap-1.5 px-1.5 pt-1 pb-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (custom) onPick(`local:${custom.slice(0, 16)}`, new Date(custom).toLocaleString(locale, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: clock !== "24h" }));
            }}
          >
            <input type="datetime-local" aria-label={t("message.schedule.sendAt")} value={custom} min={range.min} max={range.max} onChange={(e) => setCustom(e.target.value)} className={`${fieldBase} h-8 min-w-0 flex-1 px-2 text-[12px]`} />
            <button type="submit" disabled={!custom} className={`${btn.primary} h-8 px-2.5 text-[12px]`}>{t("message.schedule.set")}</button>
          </form>
          <p className="px-2.5 pb-1.5 text-[11px] text-muted">{t("message.schedule.hint")}</p>
        </>
      )}
    </div>
  );
}

/** "Scheduled" list (chat sidebar filter + the composer's "See all"): edit text/time, send now, cancel. */
export function ScheduledList({ onOpen, conversationId }: { onOpen?: (url: string) => void; conversationId?: string }) {
  const { items, reload } = useScheduled();
  const t = useT();
  const shown = conversationId ? items.filter((i) => i.conversationId === conversationId) : items;
  useEffect(() => void reload(), [reload]);
  if (!shown.length) return <p className="px-3 pt-6 text-center text-[13px] text-muted">{t("message.schedule.none")}</p>;
  return (
    <ul className="space-y-1.5">
      {shown.map((it) => (
        <ScheduledRow key={it.id} it={it} onOpen={onOpen} />
      ))}
    </ul>
  );
}

function ScheduledRow({ it, onOpen }: { it: ScheduledItem; onOpen?: (url: string) => void }) {
  const { names, me } = useChat();
  const { clock } = useTimePrefs();
  const t = useT();
  const { reload } = useScheduled();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [when, setWhen] = useState<string>("");
  const [custom, setCustom] = useState("");
  const [pending, start] = useTransition();
  const failed = it.status === "failed";
  const url = `/chat/${it.conversationId}${it.threadRootId ? `?m=${it.threadRootId}` : ""}`;
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) return void toast.error(r.error ?? "", t("message.schedule.couldntDo"));
      toast(done, { tone: "success" });
      setEditing(false);
      void reload();
    });
  const save = () => {
    const { picked } = toComposer(it.body, names);
    const w = when === "custom" ? (custom ? `local:${custom.slice(0, 16)}` : "") : when;
    if (failed && !w) return void toast(t("message.schedule.pickNewTime"), { tone: "error" });
    run(() => updateScheduledAction(it.id, { body: toStorage(text, picked), ...(w ? { when: w } : {}) }), t("message.schedule.updated"));
  };
  return (
    <li className="rounded-xl border border-border bg-surface p-2.5 dark:bg-raised">
      <div className="flex items-center gap-2 text-[12px]">
        <Icon name={failed ? "alert" : "clock"} size={13} className={failed ? "text-danger" : "text-brand-text"} />
        <span className={`font-semibold ${failed ? "text-danger" : "text-text"}`}>{failed ? t("message.schedule.notSent") : it.label}</span>
        <span className="text-muted">·</span>
        {onOpen ? (
          <button type="button" onClick={() => onOpen(url)} className="truncate text-text2 hover:underline">{it.where}{it.threadRootId ? t("message.schedule.thread") : ""}</button>
        ) : (
          <span className="truncate text-text2">{it.where}{it.threadRootId ? t("message.schedule.thread") : ""}</span>
        )}
      </div>
      {failed && it.error && <p className="mt-0.5 text-[12px] text-danger">{it.error}</p>}
      {editing ? (
        <div className="mt-2 space-y-2">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={Math.min(6, text.split("\n").length + 1)} aria-label={t("message.schedule.message")} className={`${fieldBase} w-full py-1.5 text-[13px]`} />
          <div className="flex flex-wrap items-center gap-1.5">
            <select value={when} onChange={(e) => setWhen(e.target.value)} aria-label={t("message.schedule.when")} className={`${fieldBase} h-8 px-2 text-[12px]`}>
              <option value="">{failed ? t("message.schedule.pickNewTimeOption") : t("message.schedule.keep", { label: it.label })}</option>
              {presetLabels(clock).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              <option value="custom">{t("message.schedule.custom")}</option>
            </select>
            {when === "custom" && <input type="datetime-local" aria-label={t("message.schedule.sendAt")} value={custom} min={localRange().min} max={localRange().max} onChange={(e) => setCustom(e.target.value)} className={`${fieldBase} h-8 px-2 text-[12px]`} />}
            <span className="flex-1" />
            <button type="button" onClick={() => setEditing(false)} className={`${btn.secondary} h-8 px-2.5 text-[12px]`}>{t("common.cancel")}</button>
            <button type="button" disabled={pending || !text.trim()} onClick={save} className={`${btn.primary} h-8 px-2.5 text-[12px]`}>{t("common.save")}</button>
          </div>
        </div>
      ) : (
        <>
          <div className="mt-1 line-clamp-4 text-[13px] leading-5 break-words text-text"><MessageText body={it.body} names={names} me={me.id} /></div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button type="button" disabled={pending} onClick={() => { setText(toComposer(it.body, names).text); setWhen(""); setCustom(""); setEditing(true); }} className={`${btn.secondary} h-7 px-2.5 text-[12px]`}>{t("common.edit")}</button>
            <button type="button" disabled={pending} onClick={() => run(() => sendScheduledNowAction(it.id), t("message.schedule.sent"))} className={`${btn.secondary} h-7 px-2.5 text-[12px]`}>{t("message.schedule.sendNow")}</button>
            <button
              type="button"
              disabled={pending}
              onClick={() => void confirmDialog({ title: t("message.schedule.cancelTitle"), body: t("message.schedule.cancelBody"), confirmLabel: t("message.schedule.cancelMessage"), cancelLabel: t("message.schedule.keepIt"), danger: true }).then((ok) => ok && run(() => cancelScheduledAction(it.id), t("message.schedule.cancelled")))}
              className={`${btn.ghost} h-7 px-2.5 text-[12px] text-danger`}
            >
              {t("common.cancel")}
            </button>
          </div>
        </>
      )}
    </li>
  );
}

/** "2 scheduled messages here · See all" above the message box. */
export function ScheduledBar({ conversationId, threadRootId }: { conversationId: string; threadRootId: string | null }) {
  const { items } = useScheduled();
  const t = useT();
  const [open, setOpen] = useState(false);
  const here = items.filter((i) => i.conversationId === conversationId && (i.threadRootId ?? null) === (threadRootId ?? null) && i.status === "pending");
  const failed = items.filter((i) => i.conversationId === conversationId && i.status === "failed").length;
  if (!here.length && !failed) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="mb-1.5 inline-flex items-center gap-1.5 rounded-lg px-1.5 py-0.5 text-[12px] text-text2 hover:bg-hover hover:text-text">
        <Icon name="clock" size={13} className="text-brand-text" />
        {here.length ? t("message.schedule.here", { count: here.length }) : ""}
        {failed ? <span className="text-danger">{here.length ? " · " : ""}{t("message.schedule.notSentCount", { count: failed })}</span> : null}
        <span className="font-semibold text-brand-text">{t("message.schedule.seeAll")}</span>
      </button>
      {open && (
        <Modal title={t("message.schedule.listTitle")} onClose={() => setOpen(false)} wide>
          <div className="max-h-[60vh] overflow-y-auto">
            <ScheduledList onOpen={(url) => { setOpen(false); location.href = url; }} />
          </div>
        </Modal>
      )}
    </>
  );
}
