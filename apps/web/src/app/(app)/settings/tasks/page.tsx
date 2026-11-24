import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { isAdminRole, schema, withOrg } from "@connect/db";
import { ActionForm } from "@/components/action-form";
import { card, fieldBase } from "@/components/ui";
import { requireOrg } from "@/lib/session";
import { saveTaskPrefix } from "../org-actions";

export default async function TaskSettings() {
  const { org, role } = await requireOrg();
  if (!isAdminRole(role)) redirect("/settings/profile");
  const s = await withOrg(org.id, (tx) => tx.query.orgSettings.findFirst({ where: eq(schema.orgSettings.organizationId, org.id) }));
  return (
    <section className={`${card} max-w-xl p-5`}>
      <h1 className="text-[20px] font-bold">Tasks</h1>
      <p className="mt-1 text-[13px] text-text2">Every task gets a short number people can type in chat or search, like <strong>{s?.taskPrefix ?? "T"}-12</strong>.</p>
      <ActionForm action={saveTaskPrefix} submitLabel="Save" className="mt-4 flex flex-col gap-2">
        <label htmlFor="prefix" className="text-[13px] font-semibold">Task number prefix</label>
        <input id="prefix" name="prefix" defaultValue={s?.taskPrefix ?? "T"} maxLength={6} className={`${fieldBase} h-10 w-[120px] uppercase`} />
        <p className="text-[12px] text-muted">Changing it renames every task’s number (the counting stays the same).</p>
      </ActionForm>
      <p className="mt-5 text-[13px] text-text2">Rules that act on tasks automatically (e.g. “when a task is overdue, tell the manager”) are under <a href="/tasks/automations" className="font-semibold text-brand-text">Tasks → Automations</a>.</p>
    </section>
  );
}
