import "server-only";
import { redirect } from "next/navigation";
import { and, asc, eq, isNull } from "drizzle-orm";
import { getDb, isAdminRole, schema, withOrg, type Tx } from "@connect/db";
import { TaskError, newTaskEffects, viewerFor, type TaskEffects, type Viewer } from "@connect/db/tasks";
import { ChatError } from "@connect/db/chat";
import { hiddenEmailIds, permissionsOf, type PermissionKey } from "@connect/db/people";
import { runTaskEffects } from "./effects";
import { apiPermission } from "./require-permission";
import { NO_PERMISSION } from "./permission-gates";
import { requireOrg } from "./session";

export type TaskCtx = Awaited<ReturnType<typeof requireOrg>> & { viewer: Viewer; tz: string; isAdmin: boolean; perms: Set<PermissionKey> };

/** "You don't have access to tasks — ask an admin" (no "Use tasks" permission; guests never have it). */
export const NO_TASKS = NO_PERMISSION.use_tasks;

export async function userTimezone(tx: Tx, userId: string) {
  return (await tx.query.userPrefs.findFirst({ where: eq(schema.userPrefs.userId, userId) }))?.timezone ?? "Asia/Kolkata";
}

/** Signed in + the person's permissions; null when they don't have "Use tasks". */
export async function loadTaskCtx(): Promise<TaskCtx | null> {
  const ctx = await requireOrg();
  const perms = await permissionsOf(getDb(), ctx.org.id, ctx.user.id);
  if (!perms.has("use_tasks")) return null;
  const extra = await withOrg(ctx.org.id, async (tx) => ({ viewer: await viewerFor(tx, ctx.org.id, ctx.user.id, ctx.role), tz: await userTimezone(tx, ctx.user.id) }));
  return { ...ctx, ...extra, perms, isAdmin: isAdminRole(ctx.role) };
}

/**
 * Tasks pages: signed in (IP rules checked) with "Use tasks" (Settings → Roles) — otherwise back to Home. Comes with
 * who-sees-what, the person's time zone and their permissions. `also`: further permissions the page needs
 * (e.g. view_dashboard); without them → /tasks.
 */
export async function requireTasks(also: PermissionKey[] = []) {
  const ctx = await loadTaskCtx();
  if (!ctx) redirect("/");
  if (also.some((p) => !ctx.perms.has(p))) redirect("/tasks");
  return ctx;
}

/** API routes (website + phone): apiAuth + "Use tasks" (+ `also`), else 403 "You don't have access to tasks". */
export function apiTasks(also: PermissionKey[] = []) {
  return apiPermission(["use_tasks", ...also]);
}

/** Server actions for tasks (website + phone via /api/m/rpc). Without "Use tasks": { ok: false, error: NO_TASKS }. */
export async function taskAction<T>(fn: (a: { tx: Tx; fx: TaskEffects; ctx: TaskCtx }) => Promise<T>): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const ctx = await loadTaskCtx();
  if (!ctx) return { ok: false, error: NO_TASKS };
  const fx = newTaskEffects();
  try {
    const data = await withOrg(ctx.org.id, (tx) => fn({ tx, fx, ctx }));
    await runTaskEffects(fx);
    return { ok: true, data };
  } catch (err) {
    if (err instanceof TaskError || err instanceof ChatError) return { ok: false, error: err.message };
    console.error(JSON.stringify({ level: "error", service: "web", message: "task action failed", error: err instanceof Error ? { message: err.message, stack: err.stack } : err }));
    return { ok: false, error: "Something went wrong — try again" };
  }
}

/** People, teams and projects for task screens. With `viewer`, hidden emails (privacy choice) come back blank. */
export async function teamsAndPeople(tx: Tx, orgId: string, viewer?: { userId: string; role?: string | null }) {
  const [people, teams, projects] = await Promise.all([
    tx
      .select({ id: schema.users.id, name: schema.users.name, email: schema.users.email, role: schema.members.role, image: schema.users.image })
      .from(schema.members)
      .innerJoin(schema.users, eq(schema.users.id, schema.members.userId))
      .where(and(eq(schema.members.organizationId, orgId), isNull(schema.members.deactivatedAt))) // deactivated people can't be picked
      .orderBy(asc(schema.users.name)),
    tx.select().from(schema.teams).where(eq(schema.teams.organizationId, orgId)).orderBy(asc(schema.teams.name)),
    tx.select().from(schema.projects).where(eq(schema.projects.organizationId, orgId)).orderBy(asc(schema.projects.name)),
  ]);
  const hidden = viewer ? await hiddenEmailIds(tx, orgId, viewer) : new Set<string>();
  return { people: people.map((p) => ({ ...p, name: p.name || (hidden.has(p.id) ? p.email.split("@")[0]! : p.email), email: hidden.has(p.id) ? "" : p.email })), teams, projects };
}

/** "2026-11-27T17:00" typed in `tz` → Date (UTC). */
export function localToUtc(local: string, tz: string): Date | null {
  const m = local.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/);
  if (!m) return null;
  const guess = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] ?? 23), Number(m[5] ?? 59));
  const p = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(guess));
  const g = (t: string) => Number(p.find((x) => x.type === t)?.value);
  const off = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute")) - guess;
  return new Date(guess - off);
}
