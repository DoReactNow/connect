"use client";

import { useRef, useState, useTransition } from "react";
import { deleteCustomEmojiAction } from "@/app/(app)/chat/actions";
import { Modal } from "../modal";
import { btn, field } from "../ui";
import { confirmDialog } from "../dialog";
import { toast } from "../toast";
import { CustomEmojiImg, useChatExtras } from "./extras";

const MAX = 256 * 1024;
const TYPES = ["image/png", "image/gif", "image/jpeg"];

/**
 * Owners/admins: the organisation's own emoji (emoji picker → "Add emoji"). Upload a PNG, GIF or JPEG up to 256 KB with
 * a name (2–32 of a-z 0-9 _ -); everyone can then use it as :name: and as a reaction. Remove one from the list.
 */
export function EmojiAdminModal({ onClose }: { onClose: () => void }) {
  const { emoji, reload } = useChatExtras();
  const [name, setName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const clean = name.trim().replace(/^:+|:+$/g, "").toLowerCase();
  const nameOk = /^[a-z0-9_-]{2,32}$/.test(clean);

  const choose = (f: File | undefined) => {
    setError(null);
    if (!f) return;
    if (!TYPES.includes(f.type)) return setError("Use a PNG, GIF or JPEG image");
    if (f.size > MAX) return setError(`That image is ${Math.ceil(f.size / 1024)} KB — the limit is 256 KB`);
    setFile(f);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(URL.createObjectURL(f));
    if (!name) setName(f.name.replace(/\.[^.]+$/, "").toLowerCase().replace(/[^a-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 32));
  };

  async function add() {
    if (!file || !nameOk) return;
    setBusy(true);
    setError(null);
    const fd = new FormData();
    fd.set("file", file);
    fd.set("name", clean);
    const r = await fetch("/api/chat/emoji", { method: "POST", body: fd }).catch(() => null);
    const j = r ? ((await r.json().catch(() => ({}))) as { error?: string; name?: string }) : { error: "Network error — try again" };
    setBusy(false);
    if (!r?.ok) return setError(j.error ?? "Couldn’t add it — try again");
    toast(`:${j.name}: added`, { tone: "success" });
    setName("");
    setFile(null);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(null);
    void reload();
  }

  const remove = (n: string) =>
    void confirmDialog({ title: `Remove :${n}:?`, body: "Messages that used it will show :" + n + ": as text. Reactions with it disappear from view.", confirmLabel: "Remove", danger: true }).then((ok) => {
      if (!ok) return;
      start(async () => {
        const r = await deleteCustomEmojiAction(n);
        if (!r.ok) return toast.error(r.error, "Couldn’t remove it — try again");
        toast(`:${n}: removed`, { tone: "success" });
        void reload();
      });
    });

  return (
    <div data-emoji-admin>
      <Modal title="Your team’s emoji" onClose={onClose}>
        <div className="space-y-3">
          <p className="text-[13px] text-text2">Add your logo or team jokes. Everyone in the organisation can use them in messages as <code className="rounded bg-code px-1">:name:</code> and as reactions.</p>
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => input.current?.click()} className="flex h-14 w-14 flex-none items-center justify-center overflow-hidden rounded-lg border border-dashed border-border2 bg-well text-[11px] text-text2 hover:bg-hover" aria-label="Choose an image">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {preview ? <img src={preview} alt="" className="h-10 w-10 object-contain" /> : "Image"}
            </button>
            <input ref={input} type="file" accept="image/png,image/gif,image/jpeg" hidden onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
            <label className="min-w-0 flex-1">
              <span className="mb-1 block text-[12px] font-semibold text-text2">Name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="company_logo" aria-label="Emoji name" className={`${field} h-9 text-[14px]`} />
            </label>
          </div>
          <p className="text-[12px] text-muted">PNG, GIF or JPEG, up to 256 KB (square works best). Names: 2–32 lowercase letters, numbers, _ or -.</p>
          {name && !nameOk && <p className="text-[12px] text-danger">Use 2–32 lowercase letters, numbers, _ or -</p>}
          {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
          <div className="flex justify-end">
            <button type="button" onClick={() => void add()} disabled={!file || !nameOk || busy} className={`${btn.primary} h-9 px-3.5 text-[13px]`}>{busy ? "Adding…" : "Add emoji"}</button>
          </div>
          <div className="border-t border-border pt-3">
            <p className="mb-2 text-[11px] font-bold tracking-[.04em] text-text2 uppercase">{emoji.length ? `${emoji.length} team emoji` : "No team emoji yet"}</p>
            <ul className="max-h-[220px] space-y-0.5 overflow-y-auto">
              {emoji.map((e) => (
                <li key={e.name} className="flex items-center gap-2.5 rounded-lg px-1.5 py-1 hover:bg-hover">
                  <CustomEmojiImg name={e.name} url={e.url} size={24} />
                  <span className="min-w-0 flex-1 truncate text-[13px] text-text">:{e.name}:</span>
                  <button type="button" onClick={() => remove(e.name)} className="text-[12px] font-semibold text-danger hover:underline">Remove</button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Modal>
    </div>
  );
}
