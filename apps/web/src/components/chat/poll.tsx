"use client";

import { useEffect, useState, useTransition } from "react";
import type { ChatMessagePayload } from "@connect/shared";
import { closePollAction, createPollAction, myPollVotesAction, votePollAction } from "@/app/(app)/chat/actions";
import { useTimePrefs } from "@/components/time-prefs";
import { fmtTime } from "@/lib/time-format";
import { Icon } from "../icons";
import { Modal } from "../modal";
import { btn, field, fieldBase } from "../ui";
import { confirmDialog } from "../dialog";
import { toast } from "../toast";
import { Switch } from "../switch";
import { Avatar, useChat } from "./chat-shell";
import { useT } from "@/lib/i18n/client";

/** Poll results as they travel in the message (packages/db/src/chat/core.ts → PollSummary). */
export type PollData = {
  id: string;
  question: string;
  options: { id: string; text: string; count: number; voters?: string[] }[];
  multiple: boolean;
  anonymous: boolean;
  closesAt: string | null;
  closedAt: string | null;
  createdBy: string | null;
  voters: number;
};

const MAX_OPTIONS = 10;

/** Composer "+" → Poll (decision R2-2): question, 2–10 answers, several answers, anonymous, optional closing time. */
export function PollModal({ conversationId, onClose }: { conversationId: string; onClose: () => void }) {
  const [question, setQuestion] = useState("");
  const t = useT();
  const [options, setOptions] = useState(["", ""]);
  const [multiple, setMultiple] = useState(false);
  const [anonymous, setAnonymous] = useState(false);
  const [closes, setCloses] = useState(false);
  const [closesAt, setClosesAt] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const filled = options.map((o) => o.trim()).filter(Boolean);
  const ok = question.trim() && filled.length >= 2 && (!closes || closesAt);
  const submit = () =>
    start(async () => {
      setError(null);
      const r = await createPollAction({ conversationId, question, options: filled, multiple, anonymous, closesAt: closes && closesAt ? new Date(closesAt).toISOString() : null });
      if (!r.ok) return setError(r.error);
      onClose();
    });
  return (
    <Modal title={t("message.poll.create")} onClose={onClose}>
      <div className="space-y-3">
        <label className="block">
          <span className="mb-1 block text-[13px] font-semibold text-text2">{t("message.poll.question")}</span>
          <input value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={300} placeholder={t("message.poll.questionPlaceholder")} className={`${field} h-10 text-[14px]`} />
        </label>
        <div>
          <span className="mb-1 block text-[13px] font-semibold text-text2">{t("message.poll.answers")}</span>
          <div className="space-y-1.5">
            {options.map((o, i) => (
              <div key={i} className="flex items-center gap-1.5">
                <input
                  value={o}
                  maxLength={120}
                  onChange={(e) => setOptions((l) => l.map((x, j) => (j === i ? e.target.value : x)))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && i === options.length - 1 && o.trim() && options.length < MAX_OPTIONS) {
                      e.preventDefault();
                      setOptions((l) => [...l, ""]);
                    }
                  }}
                  placeholder={t("message.poll.answerN", { n: i + 1 })}
                  aria-label={t("message.poll.answerN", { n: i + 1 })}
                  className={`${field} h-9 text-[14px]`}
                />
                {options.length > 2 && (
                  <button type="button" aria-label={t("message.poll.removeAnswer", { n: i + 1 })} onClick={() => setOptions((l) => l.filter((_, j) => j !== i))} className="inline-flex h-9 w-9 flex-none items-center justify-center rounded-md text-text2 hover:bg-hover hover:text-text">
                    <Icon name="x" size={15} />
                  </button>
                )}
              </div>
            ))}
          </div>
          {options.length < MAX_OPTIONS && (
            <button type="button" onClick={() => setOptions((l) => [...l, ""])} className="mt-1.5 inline-flex items-center gap-1 text-[13px] font-semibold text-brand-text hover:underline">
              <Icon name="plus" size={14} />{t("message.poll.addAnswer")}
            </button>
          )}
        </div>
        <div className="space-y-2 rounded-lg bg-well p-3">
          <label className="flex items-center justify-between gap-3 text-[13px] text-text"><span>{t("message.poll.several")}</span><Switch checked={multiple} onChange={setMultiple} label={t("message.poll.several")} /></label>
          <label className="flex items-center justify-between gap-3 text-[13px] text-text"><span>{t("message.poll.anonymous")} <span className="text-muted">{t("message.poll.anonymousHint")}</span></span><Switch checked={anonymous} onChange={setAnonymous} label={t("message.poll.anonymous")} /></label>
          <label className="flex items-center justify-between gap-3 text-[13px] text-text"><span>{t("message.poll.autoClose")}</span><Switch checked={closes} onChange={setCloses} label={t("message.poll.autoClose")} /></label>
          {closes && <input type="datetime-local" aria-label={t("message.poll.closesAt")} value={closesAt} onChange={(e) => setClosesAt(e.target.value)} className={`${fieldBase} h-9 w-full px-2 text-[13px]`} />}
        </div>
        {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={`${btn.secondary} h-9 px-3.5 text-[13px]`}>{t("common.cancel")}</button>
          <button type="button" onClick={submit} disabled={!ok || pending} className={`${btn.primary} h-9 px-3.5 text-[13px]`}>{pending ? t("message.poll.posting") : t("message.poll.post")}</button>
        </div>
      </div>
    </Modal>
  );
}

/** The poll inside a message: answers with bars, counts, %, who voted (unless anonymous), vote / change vote, Close. */
export function PollCard({ m }: { m: ChatMessagePayload }) {
  const { me, people, names, isOrgAdmin } = useChat();
  const { clock, locale } = useTimePrefs();
  const t = useT();
  const p = (m.data as { poll?: PollData } | null)?.poll;
  const [mineAnon, setMineAnon] = useState<string[] | null>(null);
  // My tap before the server answers; dropped as soon as new results arrive (their key changes)
  const [pendingVote, setOptimistic] = useState<{ key: string; ids: string[] } | null>(null);
  const [pending, start] = useTransition();
  const [now] = useState(Date.now);
  // Anonymous polls don't list voters, so ask for my own answers (again whenever the totals change)
  useEffect(() => {
    if (!p?.anonymous) return;
    let live = true;
    void myPollVotesAction(p.id).then((r) => live && r.ok && setMineAnon(r.data.myVotes));
    return () => { live = false; };
  }, [p?.id, p?.anonymous, p?.voters]);
  if (!p) return <p className="text-[13px] text-muted italic">{t("message.poll.gone")}</p>;
  const key = `${p.voters}:${p.options.map((o) => o.count).join(",")}`;
  const optimistic = pendingVote?.key === key ? pendingVote.ids : null;
  const closed = Boolean(p.closedAt) || Boolean(p.closesAt && new Date(p.closesAt).getTime() <= now);
  const server = p.anonymous ? (mineAnon ?? []) : p.options.filter((o) => o.voters?.includes(me.id)).map((o) => o.id);
  const mine = optimistic ?? server;
  // Counts with my pending change already applied (so the bars move as soon as I tap)
  const countOf = (o: PollData["options"][number]) => Math.max(0, o.count - (server.includes(o.id) ? 1 : 0) + (mine.includes(o.id) ? 1 : 0));
  const total = p.options.reduce((n, o) => n + countOf(o), 0);
  const canClose = !closed && (p.createdBy === me.id || isOrgAdmin);
  const vote = (id: string) => {
    if (closed || pending) return;
    const next = p.multiple ? (mine.includes(id) ? mine.filter((x) => x !== id) : [...mine, id]) : mine.includes(id) ? [] : [id];
    setOptimistic({ key, ids: next });
    start(async () => {
      const r = await votePollAction(p.id, next);
      if (!r.ok) {
        setOptimistic(null);
        toast.error(r.error, t("message.poll.voteFailed"));
      } else if (p.anonymous) setMineAnon(r.data.myVotes);
    });
  };
  const close = () =>
    void confirmDialog({ title: t("message.poll.closeTitle"), body: t("message.poll.closeBody"), confirmLabel: t("message.poll.closePoll") }).then((ok) => {
      if (ok) start(async () => { const r = await closePollAction(p.id); if (!r.ok) toast.error(r.error, t("message.poll.closeFailed")); });
    });
  return (
    <div className="w-[420px] max-w-full rounded-xl border border-border bg-surface p-3.5 text-text dark:bg-raised">
      <div className="mb-1 flex items-center gap-1.5 text-[11px] font-bold tracking-[.04em] text-text2 uppercase">
        <Icon name="list" size={13} />{t("message.poll.label")}{p.anonymous ? t("message.poll.anonTag") : ""}{p.multiple ? t("message.poll.severalTag") : ""}
      </div>
      <p className="mb-2.5 text-[15px] font-bold leading-5 break-words">{p.question}</p>
      <ul className="space-y-1.5" role={p.multiple ? "group" : "radiogroup"} aria-label={p.question}>
        {p.options.map((o) => {
          const on = mine.includes(o.id);
          const count = countOf(o);
          const pct = total ? Math.round((count / total) * 100) : 0;
          return (
            <li key={o.id}>
              <button
                type="button"
                role={p.multiple ? "checkbox" : "radio"}
                aria-checked={on}
                disabled={closed}
                onClick={() => vote(o.id)}
                className={`relative flex min-h-[38px] w-full items-center gap-2 overflow-hidden rounded-lg px-2.5 py-1.5 text-left text-[13px] shadow-[inset_0_0_0_1px_var(--c-border)] ${closed ? "cursor-default" : "hover:bg-hover"} ${on ? "shadow-[inset_0_0_0_1.5px_var(--c-brand)]" : ""}`}
              >
                <span aria-hidden className={`absolute inset-y-0 left-0 ${on ? "bg-tint" : "bg-well"}`} style={{ width: `${pct}%` }} />
                <span aria-hidden className={`relative flex h-4 w-4 flex-none items-center justify-center ${p.multiple ? "rounded" : "rounded-full"} ${on ? "bg-brand text-on-brand" : "shadow-[inset_0_0_0_1.5px_var(--c-border2)]"}`}>
                  {on && <Icon name="check" size={11} strokeWidth={3} />}
                </span>
                <span className="relative min-w-0 flex-1 font-semibold break-words">{o.text}</span>
                {!p.anonymous && o.voters?.length ? (
                  <span className="relative flex -space-x-1.5" title={o.voters.map((u) => names.get(u) ?? "?").join(", ")}>
                    {o.voters.slice(0, 3).map((u) => <span key={u} className="rounded-full ring-2 ring-surface"><Avatar person={people.get(u) ?? { id: u, name: names.get(u) ?? "?" }} size={18} /></span>)}
                  </span>
                ) : null}
                <span className="tnum relative w-[64px] flex-none text-right text-[12px] text-text2">{count} · {pct}%</span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-2.5 flex items-center gap-2 text-[12px] text-muted">
        <span>{t("message.poll.voted", { count: p.voters })}</span>
        <span aria-hidden>·</span>
        {closed ? (
          <span className="inline-flex items-center gap-1 font-semibold text-text2"><Icon name="lock" size={12} />{t("message.poll.closed")}</span>
        ) : p.closesAt ? (
          <span>{t("message.poll.closes", { when: `${new Date(p.closesAt).toLocaleDateString(locale, { day: "numeric", month: "short" })} ${fmtTime(p.closesAt, clock, undefined, locale)}` })}</span>
        ) : (
          <span>{p.multiple ? t("message.poll.pickOneOrMore") : t("message.poll.pickOne")}{mine.length ? t("message.poll.tapToChange") : ""}</span>
        )}
        <span className="flex-1" />
        {canClose && <button type="button" onClick={close} disabled={pending} className="font-semibold text-text2 hover:text-text hover:underline">{t("message.poll.closePoll")}</button>}
      </div>
    </div>
  );
}
