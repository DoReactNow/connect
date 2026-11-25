"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { sendMessageAction } from "../chat/actions";
import { CreateTaskModal } from "@/components/tasks/create-task-modal";
import { Icon } from "@/components/icons";
import { btn } from "@/components/ui";
import { useT } from "@/lib/i18n/client";

/**
 * Activity preview composer (design board "Activity"): reply right here — into the message's thread when it has
 * one, otherwise into the conversation — or turn the message into a task.
 */
export function ActivityReply(props: { conversationId: string; threadRootId: string | null; placeholder: string; where: string; focus: { id: string; body: string; authorId: string | null; authorName: string } | null; tasksOn: boolean }) {
  const router = useRouter();
  const t = useT();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [task, setTask] = useState(false);
  const [pending, start] = useTransition();
  const send = () =>
    start(async () => {
      setError(null);
      const r = await sendMessageAction({ conversationId: props.conversationId, body: text.trim(), threadRootId: props.threadRootId, clientId: crypto.randomUUID() });
      if (!r.ok) return setError(r.error);
      setText("");
      setSent(true);
      router.refresh();
    });
  return (
    <div className="border-t border-border bg-well px-5 pt-3 pb-4">
      <div className="flex items-center gap-2 rounded-[14px] border border-border2 bg-surface py-1.5 pr-1.5 pl-3.5 focus-within:border-brand focus-within:ring-[3px] focus-within:ring-tint">
        <label htmlFor="actreply" className="sr-only">{props.placeholder}</label>
        <input
          id="actreply"
          value={text}
          onChange={(e) => { setText(e.target.value); setSent(false); }}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && text.trim()) { e.preventDefault(); send(); } }}
          placeholder={props.placeholder}
          className="h-8 min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-muted focus-visible:outline-none"
        />
        {props.tasksOn && props.focus && (
          <button type="button" onClick={() => setTask(true)} className={`${btn.secondary} h-8 flex-none gap-1.5 px-2.5 text-[12px]`}>
            <Icon name="newtask" size={14} /><span className="whitespace-nowrap">{t("activity.createTask")}</span>
          </button>
        )}
        <button type="button" aria-label={t("common.send")} disabled={!text.trim() || pending} onClick={send} className={`${btn.primary} h-8 w-9 flex-none`}>
          <Icon name="send" size={15} strokeWidth={2} />
        </button>
      </div>
      {error && <p role="alert" className="mt-1.5 text-[12px] text-danger">{error}</p>}
      {sent && !error && <p aria-live="polite" className="mt-1.5 text-[12px] text-text2">{props.threadRootId ? t("activity.sentInThread") : t("activity.sent")}</p>}
      {task && props.focus && (
        <CreateTaskModal
          onClose={() => setTask(false)}
          from={{ messageId: props.focus.id, text: props.focus.body, authorId: props.focus.authorId, authorName: props.focus.authorName, where: props.where }}
          onCreated={(key) => { setTask(false); router.push(`/tasks?t=${key}`); }}
        />
      )}
    </div>
  );
}
