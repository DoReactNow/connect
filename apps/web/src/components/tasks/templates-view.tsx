"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { deleteTemplateAction } from "@/app/(app)/tasks/actions";
import { confirmDialog } from "@/components/dialog";
import { toast } from "@/components/toast";

export function TemplatesView({ templates }: { templates: { id: string; name: string; project: string | null; checklist: number; review: boolean }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <section className="mt-6 rounded-xl border border-border bg-surface p-5">
      <h2 className="text-[16px] font-bold">Task templates</h2>
      <p className="mt-1 text-[13px] text-text2">Reusable tasks with a checklist (e.g. “New dealer onboarding”). To make one, tick “Also save as a template” when you create a task with the ☑ button on a chat message or “New task”; pick it from “Start from a template” next time.</p>
      <ul className="mt-3 flex flex-col">
        {templates.length === 0 && <li className="text-[14px] text-muted">No templates yet.</li>}
        {templates.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-2 border-t border-border py-2.5 text-[14px]">
            <span className="font-semibold">{t.name}</span>
            <span className="text-[12px] text-muted">{[t.project ? `in ${t.project}` : "any project", t.checklist ? `${t.checklist} checklist items` : null, t.review ? "needs review" : null].filter(Boolean).join(" · ")}</span>
            <button type="button" disabled={pending} onClick={async () => { if (await confirmDialog({ title: `Delete the template “${t.name}”?`, body: "Tasks made from it stay.", danger: true })) start(async () => { const r = await deleteTemplateAction(t.id); if (!r.ok) toast.error(r.error); router.refresh(); }); }} className="ml-auto text-[13px] font-semibold text-danger">Delete</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
