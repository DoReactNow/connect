"use server";

import { revalidatePath } from "next/cache";
import { getDb, isAdminRole } from "@connect/db";
import { assignCustomRole, deleteCustomRole, markExport, PeopleError, requestExport, saveCustomRole, type Actor } from "@connect/db/people";
import { logError } from "@connect/shared";
import { clientIp } from "@/lib/access";
import { exportQueue } from "@/lib/export-queue";
import { requireOrg } from "@/lib/session";

type R = { ok: true; message?: string } | { ok: false; error: string };

async function actor() {
  const ctx = await requireOrg();
  return { ctx, actor: { userId: ctx.user.id, role: ctx.role, ip: await clientIp() } satisfies Actor };
}

async function attempt(fn: () => Promise<string | void>, paths: string[]): Promise<R> {
  try {
    const message = await fn();
    for (const p of paths) revalidatePath(p);
    return { ok: true, message: message || undefined };
  } catch (e) {
    if (e instanceof PeopleError) return { ok: false, error: e.message };
    throw e;
  }
}

// ---------- Custom roles (R2-5) ----------

export async function saveRoleAction(input: { id?: string | null; name: string; description?: string; baseRole: string; permissions: string[] }): Promise<R> {
  const { ctx, actor: a } = await actor();
  if (!isAdminRole(ctx.role)) return { ok: false, error: "Only owners and admins can manage roles" };
  return attempt(async () => {
    const row = await saveCustomRole(getDb(), ctx.org.id, a, {
      id: input.id ? String(input.id) : null,
      name: String(input.name ?? ""),
      description: input.description ? String(input.description) : null,
      baseRole: String(input.baseRole ?? ""),
      permissions: Array.isArray(input.permissions) ? input.permissions.map(String) : [],
    });
    return input.id ? `Saved “${row.name}”.` : `Role “${row.name}” created. Give it to people in Members.`;
  }, ["/settings/roles", "/settings/members"]);
}

export async function deleteRoleAction(id: string): Promise<R> {
  const { ctx, actor: a } = await actor();
  return attempt(async () => {
    await deleteCustomRole(getDb(), ctx.org.id, a, String(id));
    return "Role deleted. People who had it keep their starting role.";
  }, ["/settings/roles", "/settings/members"]);
}

/** Members → drawer → Role: a custom role (or null to remove it). */
export async function assignRoleAction(userId: string, roleId: string | null): Promise<R> {
  const { ctx, actor: a } = await actor();
  return attempt(async () => {
    await assignCustomRole(getDb(), ctx.org.id, a, String(userId), roleId ? String(roleId) : null);
    return roleId ? "Role changed." : "Custom role removed.";
  }, ["/settings/members", "/settings/roles"]);
}

// ---------- Workspace export (R2-7) ----------

export async function requestExportAction(): Promise<R> {
  const { ctx, actor: a } = await actor();
  return attempt(async () => {
    const job = await requestExport(getDb(), ctx.org.id, a);
    try {
      await exportQueue().add("build", { exportId: job.id }, { jobId: `export-${job.id}` });
    } catch (err) {
      logError("web", "export queue failed", err, { exportId: job.id });
      await markExport(getDb(), job, { status: "failed", error: "background service unreachable", finishedAt: new Date() });
      throw new PeopleError("Couldn’t start the export — the background service isn’t reachable. Try again in a minute.");
    }
    return "Export started. We’ll notify you and email you when it’s ready — big workspaces can take a few minutes.";
  }, ["/settings/export"]);
}
