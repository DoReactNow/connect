"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createChannelAction, openDirectAction } from "@/app/(app)/chat/actions";
import { Modal } from "../modal";
import { btn, field } from "../ui";
import { Avatar, useChat } from "./chat-shell";
import { useT } from "@/lib/i18n/client";

export function PeoplePicker({ selected, onChange, exclude = [] }: { selected: string[]; onChange: (ids: string[]) => void; exclude?: string[] }) {
  const { people } = useChat();
  const [q, setQ] = useState("");
  const t = useT();
  const list = [...people.values()].filter((p) => !exclude.includes(p.id) && !p.deactivated && (p.name + p.email).toLowerCase().includes(q.toLowerCase()));
  return (
    <div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("chat.newConv.searchPeople")} className={`${field} h-9 text-[14px]`} aria-label={t("chat.newConv.searchPeople")} />
      <ul className="mt-2 max-h-[240px] overflow-y-auto rounded-md border border-border">
        {list.map((p) => {
          const on = selected.includes(p.id);
          return (
            <li key={p.id}>
              <button type="button" onClick={() => onChange(on ? selected.filter((x) => x !== p.id) : [...selected, p.id])} className={`flex w-full items-center gap-2 px-3 py-2 text-left text-[14px] hover:bg-hover ${on ? "bg-tint" : ""}`}>
                <Avatar person={p} size={24} />
                <span className="flex-1 truncate">{p.name}<span className="ml-1 text-[12px] text-muted">{p.email}</span></span>
                {on && <span className="text-brand-text">✓</span>}
              </button>
            </li>
          );
        })}
        {!list.length && <li className="px-3 py-3 text-[13px] text-muted">{t("chat.newConv.nobody")}</li>}
      </ul>
    </div>
  );
}

export function NewConversationDialog({ mode, onClose }: { mode: "channel" | "dm"; onClose: () => void }) {
  const router = useRouter();
  const { me, refresh } = useChat();
  const t = useT();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [topic, setTopic] = useState("");
  const [priv, setPriv] = useState(false);

  const go = (r: { ok: true; data: { id: string } } | { ok: false; error: string }) => {
    if (!r.ok) return setError(r.error);
    onClose();
    void refresh();
    router.push(`/chat/${r.data.id}`);
  };

  return (
    <Modal title={mode === "dm" ? t("chat.newConv.titleDm") : t("chat.newConv.titleChannel")} onClose={onClose}>
      {mode === "dm" ? (
        <div className="flex flex-col gap-3">
          <p className="text-[13px] text-text2">{t("chat.newConv.dmHelp")}</p>
          <PeoplePicker selected={selected} onChange={setSelected} exclude={[me.id]} />
          <button type="button" disabled={pending || !selected.length} onClick={() => start(async () => go(await openDirectAction(selected)))} className={`${btn.primary} h-10 text-sm`}>
            {selected.length > 1 ? t("chat.newConv.startGroup", { count: selected.length + 1 }) : t("chat.newConv.openConversation")}
          </button>
        </div>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => go(await createChannelAction({ name, kind: priv ? "private" : "channel", topic, memberIds: selected })));
          }}
        >
          <label className="text-[13px] font-semibold" htmlFor="ch-name">{t("chat.newConv.name")}</label>
          <input id="ch-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("chat.newConv.namePlaceholder")} className={`${field} h-10 text-[14px]`} />
          <label className="text-[13px] font-semibold" htmlFor="ch-topic">{t("chat.newConv.topic")}</label>
          <input id="ch-topic" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder={t("chat.newConv.topicPlaceholder")} className={`${field} h-10 text-[14px]`} />
          <label className="flex items-center gap-2 text-[14px]">
            <input type="checkbox" checked={priv} onChange={(e) => setPriv(e.target.checked)} className="h-4 w-4 accent-[var(--c-brand)]" />
            {t("chat.newConv.private")}
          </label>
          <div className="text-[13px] font-semibold">{t("chat.newConv.addPeople")}</div>
          <PeoplePicker selected={selected} onChange={setSelected} exclude={[me.id]} />
          <button type="submit" disabled={pending || !name.trim()} className={`${btn.primary} h-10 text-sm`}>{pending ? t("chat.newConv.creating") : t("chat.newConv.create")}</button>
        </form>
      )}
      {error && <p role="alert" className="mt-3 text-[13px] text-danger">{error}</p>}
    </Modal>
  );
}
