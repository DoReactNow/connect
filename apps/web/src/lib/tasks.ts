import "server-only";
import { and, asc, eq, isNull } from "drizzle-orm";
import { isAdminRole, schema, withOrg, type Tx } from "@connect/db";
import { TaskError, newTaskEffects, viewerFor, type TaskEffects, type Viewer } from "@connect/db/tasks";
import { ChatError } from "@connect/db/chat";
import { hiddenEmailIds } from "@connect/db/people";
import { runTaskEffects } from "./effects";
import { requireOrg } from "./session";

export type TaskCtx = Awaited<ReturnType<typeof requireOrg>> & { viewer: Viewer; tz: string; isAdmin: boolean };

export async function userTimezone(tx: Tx, userId: string) {
  return (await tx.query.userPrefs.findFirst({ where: eq(schema.userPrefs.userId, userId) }))?.timezone ?? "Asia/Kolkata";
}

/** Signed in (IP rules checked), with who-sees-what and the person's time zone. */
export async function requireTasks() {
  const ctx = await requireOrg();
  const extra = await withOrg(ctx.org.id, async (tx) => ({ viewer: await viewerFor(tx, ctx.org.id, ctx.user.id, ctx.role), tz: await userTimezone(tx, ctx.user.id) }));
  return { ...ctx, ...extra, isAdmin: isAdminRole(ctx.role) } as TaskCtx;
}

export async function taskAction<T>(fn: (a: { tx: Tx; fx: TaskEffects; ctx: TaskCtx }) => Promise<T>): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const ctx = await requireTasks();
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
