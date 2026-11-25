"use client";

import { useEffect, useState } from "react";
import { messageEditsAction } from "@/app/(app)/chat/actions";
import { useTimePrefs } from "@/components/time-prefs";
import { fmtTime } from "@/lib/time-format";
import { Modal } from "../modal";
import { useChat } from "./chat-shell";
import { MessageText } from "./message-text";
import { useT } from "@/lib/i18n/client";

type Version = { body: string; at: string; current: boolean; original: boolean };

/** "(edited)" → every version of the message, newest first, the original at the bottom. */
export function EditHistory({ messageId, onClose }: { messageId: string; onClose: () => void }) {
  const { names, me } = useChat();
  const { clock, locale } = useTimePrefs();
  const t = useT();
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void messageEditsAction(messageId).then((r) => {
      if (!live) return;
      if (r.ok) setVersions(r.data.versions);
      else setError(r.error);
    });
    return () => { live = false; };
  }, [messageId]);
  const when = (iso: string) => `${new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "short" })}, ${fmtTime(iso, clock, undefined, locale)}`;
  return (
    <Modal title={t("message.history.title")} onClose={onClose}>
      {error ? (
        <p role="alert" className="text-[13px] text-danger">{error}</p>
      ) : !versions ? (
        <p className="text-[13px] text-muted">{t("common.loading")}</p>
      ) : (
        <ol className="max-h-[60vh] space-y-2 overflow-y-auto">
          {versions.map((v, i) => (
            <li key={i} className={`rounded-lg border p-2.5 ${v.current ? "border-brand bg-tint/40" : "border-border bg-surface dark:bg-raised"}`}>
              <div className="mb-1 flex items-center gap-2 text-[12px]">
                <span className="font-bold text-text">{v.current ? t("message.history.now") : v.original ? t("message.history.original") : t("message.history.version", { n: versions.length - i })}</span>
                <span className="tnum text-muted">{v.current && !v.original ? t("message.history.editedAt", { when: when(v.at) }) : t("message.history.writtenAt", { when: when(v.at) })}</span>
              </div>
              <div className="text-[13px] leading-5 break-words text-text">{v.body ? <MessageText body={v.body} names={names} me={me.id} /> : <span className="text-muted italic">{t("message.history.noText")}</span>}</div>
            </li>
          ))}
        </ol>
      )}
    </Modal>
  );
}
