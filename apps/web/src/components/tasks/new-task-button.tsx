"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { CreateTaskModal } from "./create-task-modal";
import { Icon } from "../icons";
import { useT } from "@/lib/i18n/client";

/**
 * Full task form (templates, checklist, review, time zone) — the quick-add box covers the simple case.
 * `icon` = the small + in the Tasks menu header. Only the page's main button (listen) opens on ⌘K → "Create task".
 */
export function NewTaskButton({ projectId, variant = "button", listen = true }: { projectId?: string; variant?: "button" | "icon"; listen?: boolean }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const t = useT();
  // ⌘K → "Create task" opens /tasks?new=1
  useEffect(() => {
    if (!listen || sp.get("new") !== "1") return;
    setOpen(true);
    const q = new URLSearchParams(sp.toString());
    q.delete("new");
    router.replace(q.size ? `${path}?${q}` : path);
  }, [sp, path, router, listen]);
  return (
    <>
      {variant === "icon" ? (
        <button type="button" onClick={() => setOpen(true)} aria-label={t("tasks.newTask")} title={t("tasks.newTask")} className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] text-text2 hover:bg-hover hover:text-text"><Icon name="plus" size={17} /></button>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-[10px] bg-brand px-3.5 text-[13px] font-semibold text-on-brand hover:bg-brand-hover"><Icon name="plus" size={15} strokeWidth={2} />{t("tasks.newTask")}</button>
      )}
      {open && (
        <CreateTaskModal
          projectId={projectId}
          onClose={() => setOpen(false)}
          onCreated={(key) => { const q = new URLSearchParams(sp.toString()); q.delete("new"); q.set("t", key); router.push(`${path}?${q}`); }}
        />
      )}
    </>
  );
}
