"use server";

import { revalidatePath } from "next/cache";
import { and, eq, ne } from "drizzle-orm";
import { audit, can, getDb, ROLE_LABELS, schema, withOrg, type Role } from "@connect/db";
import {
  changeRole, createInvite, deactivateMember, parseUsersCsv, PeopleError, reactivateMember, removeMember, resendInvite, resetTwoFactor,
  revokeInvite, signOutEverywhere, type Actor, type CsvUserRow,
} from "@connect/db/people";
import { logError } from "@connect/shared";
import { clientIp } from "@/lib/access";
import { appUrl, inviteEmail, sendMail } from "@/lib/mail";
import { requireOrg } from "@/lib/session";

type R = { ok: true; message?: string } | { ok: false; error: string };
type Ctx = Awaited<ReturnType<typeof requireOrg>>;

async function ctxFor(permission: "members.invite" | "members.manage" | "security.manage") {
  const ctx = await requireOrg();
  if (!can(ctx.role, permission)) throw new Error("Only owners and admins can do this");
  return { ctx, actor: { userId: ctx.user.id, role: ctx.role, ip: await clientIp() } satisfies Actor };
}

async function attempt(fn: () => Promise<string | void>, paths: string[] = ["/settings/members"]): Promise<R> {
  try {
    const message = await fn();
    for (const p of paths) revalidatePath(p);
    return { ok: true, message: message || undefined };
  } catch (e) {
    if (e instanceof PeopleError) return { ok: false, error: e.message };
    throw e;
  }
}

async function sendInvite(ctx: Ctx, inv: { id: string; email: string; role: string | null; expiresAt: Date }) {
  const role = ROLE_LABELS[(inv.role ?? "member") as Role] ?? "Member";
  try {
    await sendMail({ to: inv.email, ...inviteEmail({ orgName: ctx.org.name, inviter: ctx.user.name || ctx.user.email, role, url: appUrl(`/invite/${inv.id}`), expiresAt: inv.expiresAt }) });
    return true;
  } catch (err) {
    logError("web", "invite email failed", err, { to: inv.email });
    return false;
  }
}

const splitEmails = (raw: string) => [...new Set(raw.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean))];

/** Invite one or more emails with a role (Members → Invite people, and the wizard's step 3). */
export async function inviteEmails(form: FormData): Promise<R> {
  const { ctx, actor } = await ctxFor("members.invite");
  const emails = splitEmails(String(form.get("emails") ?? ""));
  const role = String(form.get("role") ?? "member");
  const teamId = String(form.get("teamId") ?? "") || null;
  if (!emails.length) return { ok: false, error: "Enter at least one email address" };
  if (emails.length > 50) return { ok: false, error: "Up to 50 at a time — use a CSV for more" };
  const done: string[] = [];
  const failed: string[] = [];
  let mailFailed = 0;
  for (const email of emails) {
    try {
      const inv = await createInvite(getDb(), ctx.org.id, actor, { email, role, teamId });
      if (!(await sendInvite(ctx, inv))) mailFailed++;
      done.push(email);
    } catch (e) {
      if (!(e instanceof PeopleError)) throw e;
      failed.push(e.message);
    }
  }
  revalidatePath("/settings/members");
  if (!done.length) return { ok: false, error: failed.join(" · ") };
  const msg = `Invited ${done.length} ${done.length === 1 ? "person" : "people"}.` + (failed.length ? ` Skipped: ${failed.join(" · ")}` : "") + (mailFailed ? ` ${mailFailed} email(s) couldn’t be sent — use “Copy link”.` : "");
  return { ok: true, message: msg };
}

export async function resendInviteAction(id: string): Promise<R> {
  const { ctx, actor } = await ctxFor("members.invite");
  return attempt(async () => {
    const inv = await resendInvite(getDb(), ctx.org.id, actor, id);
    return (await sendInvite(ctx, inv)) ? `Sent again to ${inv.email}.` : "Link renewed, but the email couldn’t be sent — use “Copy link”.";
  });
}

export async function revokeInviteAction(id: string): Promise<R> {
  const { ctx, actor } = await ctxFor("members.invite");
  return attempt(async () => {
    await revokeInvite(getDb(), ctx.org.id, actor, id);
    return "Invite cancelled — the link no longer works.";
  });
}

// ---------- CSV import ----------

async function csvContext(orgId: string, role: string) {
  const db = getDb();
  const [teams, members, pending] = await Promise.all([
    withOrg(orgId, (tx) => tx.select({ id: schema.teams.id, name: schema.teams.name }).from(schema.teams).where(eq(schema.teams.organizationId, orgId))),
    db.select({ email: schema.users.email }).from(schema.members).innerJoin(schema.users, eq(schema.users.id, schema.members.userId)).where(eq(schema.members.organizationId, orgId)),
    db.select({ email: schema.invitations.email }).from(schema.invitations).where(and(eq(schema.invitations.organizationId, orgId), eq(schema.invitations.status, "pending"))),
  ]);
  return { teams, members: members.map((m) => m.email), pending: pending.map((p) => p.email), allowOwner: role === "owner" };
}

/** Step 1: check the file and show every row with its problems. Nothing is saved. */
export async function previewUsersCsv(text: string): Promise<{ ok: true; rows: CsvUserRow[] } | { ok: false; error: string }> {
  const { ctx } = await ctxFor("members.invite");
  if (text.length > 512_000) return { ok: false, error: "The file is too big (max 500 KB)." };
  const r = parseUsersCsv(text, await csvContext(ctx.org.id, ctx.role));
  return r.error ? { ok: false, error: r.error } : { ok: true, rows: r.rows };
}

/** Step 2: invite every row without errors (checked again on the server). */
export async function applyUsersCsv(text: string): Promise<R> {
  const { ctx, actor } = await ctxFor("members.invite");
  const r = parseUsersCsv(text, await csvContext(ctx.org.id, ctx.role));
  if (r.error) return { ok: false, error: r.error };
  const good = r.rows.filter((x) => !x.errors.length);
  if (!good.length) return { ok: false, error: "No rows to import — fix the errors first." };
  let sent = 0;
  const failed: string[] = [];
  for (const row of good) {
    try {
      const inv = await createInvite(getDb(), ctx.org.id, actor, { email: row.email, role: row.role, name: row.name, teamId: row.teamId });
      if (await sendInvite(ctx, inv)) sent++;
    } catch (e) {
      if (!(e instanceof PeopleError)) throw e;
      failed.push(`line ${row.line}: ${e.message}`);
    }
  }
  await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "members.csv_imported", ipAddress: actor.ip, data: { rows: r.rows.length, invited: good.length - failed.length, skipped: r.rows.length - good.length + failed.length } });
  revalidatePath("/settings/members");
  return { ok: true, message: `Invited ${good.length - failed.length} of ${r.rows.length} people (${sent} emails sent).${failed.length ? ` Problems: ${failed.join("; ")}` : ""}` };
}

// ---------- members ----------

export async function changeRoleAction(userId: string, role: string): Promise<R> {
  const { ctx, actor } = await ctxFor("members.manage");
  return attempt(async () => {
    await changeRole(getDb(), ctx.org.id, actor, userId, role);
    return `Role changed to ${ROLE_LABELS[role as Role] ?? role}.`;
  });
}

export async function setActiveAction(userId: string, active: boolean): Promise<R> {
  const { ctx, actor } = await ctxFor("members.manage");
  return attempt(async () => {
    if (active) await reactivateMember(getDb(), ctx.org.id, actor, userId);
    else await deactivateMember(getDb(), ctx.org.id, actor, userId);
    return active ? "Reactivated — they can sign in again." : "Deactivated — they can’t open this organisation any more. Their messages and tasks stay.";
  });
}

export async function removeMemberAction(userId: string): Promise<R> {
  const { ctx, actor } = await ctxFor("members.manage");
  return attempt(async () => {
    await removeMember(getDb(), ctx.org.id, actor, userId);
    return "Removed from the organisation.";
  });
}

export async function signOutMemberAction(userId: string): Promise<R> {
  const { ctx, actor } = await ctxFor("members.manage");
  return attempt(async () => `Signed out of ${await signOutEverywhere(getDb(), ctx.org.id, actor, userId)} device(s).`);
}

export async function resetTwoFactorAction(userId: string): Promise<R> {
  const { ctx, actor } = await ctxFor("members.manage");
  return attempt(async () => {
    await resetTwoFactor(getDb(), ctx.org.id, actor, userId);
    return "Two-step sign-in removed. They can set it up again in Settings → Security.";
  });
}

// ---------- security ----------

export async function setRequire2fa(on: boolean): Promise<R> {
  const { ctx, actor } = await ctxFor("security.manage");
  if (on && !ctx.user.twoFactorEnabled) return { ok: false, error: "Turn on two-step sign-in for yourself first (above), so you aren’t locked out." };
  await withOrg(ctx.org.id, (tx) =>
    tx.insert(schema.orgSettings).values({ organizationId: ctx.org.id, require2fa: on, updatedBy: ctx.user.id }).onConflictDoUpdate({ target: schema.orgSettings.organizationId, set: { require2fa: on, updatedAt: new Date(), updatedBy: ctx.user.id } }),
  );
  await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: on ? "security.2fa_required" : "security.2fa_optional", targetType: "organization", targetId: ctx.org.id, ipAddress: actor.ip });
  revalidatePath("/settings/security");
  return { ok: true, message: on ? "Everyone must now set up two-step sign-in the next time they open Connect." : "Two-step sign-in is optional again." };
}

/** After the browser turns 2FA on/off with Better Auth, record what actually happened in the audit log. */
export async function recordTwoFactorChange(): Promise<R> {
  const ctx = await requireOrg({ allowMissing2fa: true });
  const u = await getDb().query.users.findFirst({ where: eq(schema.users.id, ctx.user.id), columns: { twoFactorEnabled: true } });
  await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: u?.twoFactorEnabled ? "security.2fa_enabled" : "security.2fa_disabled", targetType: "user", targetId: ctx.user.id, ipAddress: await clientIp() });
  revalidatePath("/settings/security");
  return { ok: true };
}

/** Sign out one of my other devices. */
export async function revokeMySession(id: string): Promise<R> {
  const ctx = await requireOrg({ allowMissing2fa: true });
  if (id === ctx.session.id) return { ok: false, error: "That’s this device — use Sign out instead." };
  await getDb().delete(schema.sessions).where(and(eq(schema.sessions.id, id), eq(schema.sessions.userId, ctx.user.id)));
  await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "auth.session_revoked", targetType: "session", targetId: id, ipAddress: await clientIp() });
  revalidatePath("/settings/security");
  return { ok: true, message: "Signed out of that device." };
}

export async function revokeMyOtherSessions(): Promise<R> {
  const ctx = await requireOrg({ allowMissing2fa: true });
  const gone = await getDb().delete(schema.sessions).where(and(eq(schema.sessions.userId, ctx.user.id), ne(schema.sessions.id, ctx.session.id))).returning({ id: schema.sessions.id });
  await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "auth.other_sessions_revoked", data: { sessions: gone.length }, ipAddress: await clientIp() });
  revalidatePath("/settings/security");
  return { ok: true, message: gone.length ? `Signed out of ${gone.length} other device(s).` : "No other devices were signed in." };
}
