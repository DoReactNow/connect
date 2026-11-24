"use client";

import { Fragment, type ReactNode } from "react";

/**
 * Safe renderer for message text (no HTML): ```code blocks```, `code`, **bold**, _italic_, ~strike~,
 * links, <@userId> mentions, @channel/@here, line breaks.
 */
export function MessageText({ body, names, me }: { body: string; names: Map<string, string>; me: string }) {
  const parts = body.split(/```/);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <pre key={i} className="my-1 overflow-x-auto rounded-md bg-code p-2 font-mono text-[13px] leading-5 whitespace-pre-wrap">{part.replace(/^\w*\n/, "")}</pre>
        ) : (
          <Fragment key={i}>{inline(part, names, me)}</Fragment>
        ),
      )}
    </>
  );
}

const TOKEN = /(`[^`\n]+`)|(<@[A-Za-z0-9_-]+>)|(https?:\/\/[^\s<>()"']+)|(\*\*[^*\n]+\*\*)|(\b_[^_\n]+_\b)|(~[^~\n]+~)|((?:^|(?<=\s))@(?:channel|here|everyone)\b)/g;

function inline(text: string, names: Map<string, string>, me: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let k = 0;
  for (const m of text.matchAll(TOKEN)) {
    const idx = m.index ?? 0;
    if (idx > last) out.push(...lines(text.slice(last, idx), k++));
    const t = m[0];
    if (m[1]) out.push(<code key={k++} className="rounded bg-code px-1 py-0.5 font-mono text-[13px]">{t.slice(1, -1)}</code>);
    else if (m[2]) {
      const id = t.slice(2, -1);
      out.push(
        <span key={k++} className={`rounded px-0.5 font-semibold ${id === me ? "bg-warn-tint text-warning" : "bg-tint text-brand-text"}`}>@{names.get(id) ?? "someone"}</span>,
      );
    } else if (m[3]) {
      const url = t.replace(/[.,;:!?]+$/, "");
      out.push(<a key={k++} href={url} target="_blank" rel="noreferrer noopener" className="break-all text-brand-text underline-offset-2 hover:underline">{url}</a>);
      if (url.length < t.length) out.push(t.slice(url.length));
    } else if (m[4]) out.push(<strong key={k++}>{t.slice(2, -2)}</strong>);
    else if (m[5]) out.push(<em key={k++}>{t.slice(1, -1)}</em>);
    else if (m[6]) out.push(<s key={k++}>{t.slice(1, -1)}</s>);
    else if (m[7]) out.push(<span key={k++} className="rounded bg-warn-tint px-0.5 font-semibold text-warning">{t}</span>);
    last = idx + t.length;
  }
  if (last < text.length) out.push(...lines(text.slice(last), k++));
  return out;
}

function lines(s: string, key: number): ReactNode[] {
  const ls = s.split("\n");
  return ls.flatMap((l, i) => (i ? [<br key={`${key}-br-${i}`} />, l] : [l]));
}

/** "@Name" in the composer ⇄ <@id> in storage. */
export function toStorage(text: string, picked: { id: string; name: string }[]) {
  let out = text;
  for (const p of [...picked].sort((a, b) => b.name.length - a.name.length)) out = out.split(`@${p.name}`).join(`<@${p.id}>`);
  return out;
}
export function toComposer(body: string, names: Map<string, string>) {
  const picked: { id: string; name: string }[] = [];
  const text = body.replace(/<@([A-Za-z0-9_-]+)>/g, (_, id: string) => {
    const name = names.get(id) ?? "someone";
    if (!picked.some((p) => p.id === id)) picked.push({ id, name });
    return `@${name}`;
  });
  return { text, picked };
}
