"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { CreateTaskModal } from "./create-task-modal";

/** Full task form (templates, checklist, review, time zone) — the quick-add box covers the simple case. */
export function NewTaskButton({ projectId }: { projectId?: string }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  // ⌘K → "Create task" opens /tasks?new=1
  useEffect(() => {
    if (sp.get("new") !== "1") return;
    setOpen(true);
    const q = new URLSearchParams(sp.toString());
    q.delete("new");
    router.replace(q.size ? `${path}?${q}` : path);
  }, [sp, path, router]);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="h-8 rounded-md bg-brand px-3 text-[13px] font-semibold text-on-brand hover:bg-brand-hover">New task</button>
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
