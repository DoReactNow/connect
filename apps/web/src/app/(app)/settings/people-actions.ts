"use server";

import { revalidatePath } from "next/cache";
import { and, eq, gt, inArray, isNull, ne, sql } from "drizzle-orm";
import { audit, can, getDb, ROLE_LABELS, schema, withOrg, type Role } from "@connect/db";
import { deleteUser, dropOrphanPushDevices,
  changeRole, createInvite, deactivateMember, parseUsersCsv, PeopleError, reactivateMember, removeMember, resendInvite, resetTwoFactor,
  revokeInvite, signOutEverywhere, updateInviteLink, erasePersonalData, hasPermission, type Actor, type CsvUserRow, type InviteLink,
} from "@connect/db/people";
import { logError } from "@connect/shared";
import { clientIp } from "@/lib/access";
import { appUrl, inviteEmail, sendMail } from "@/lib/mail";
import { notificationsQueue } from "@/lib/queue";
import { NO_PERMISSION } from "@/lib/permission-gates";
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

async function sendInvite(ctx: Ctx, inv: { id: string; email: string; role: string | null; expiresAt: Date; external?: boolean }) {
  const role = inv.external ? "Client" : (ROLE_LABELS[(inv.role ?? "member") as Role] ?? "Member");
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
  // "Invite people" (Settings → Roles; owners and admins always have it). Non-admins invite as Member, Guest or
  // Client only — checked in createInvite
  const ctx = await requireOrg();
  if (!(await hasPermission(getDb(), ctx.org.id, ctx.user.id, "invite_people"))) return { ok: false, error: NO_PERMISSION.invite_people };
  const actor: Actor = { userId: ctx.user.id, role: ctx.role, ip: await clientIp(), canInvite: true };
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

/** Settings → Members → Delete user: remove from this organisation and, if it's their only one, delete the account. */
export async function deleteUserAction(userId: string): Promise<R> {
  const { ctx, actor } = await ctxFor("members.manage");
  return attempt(async () => ((await deleteUser(getDb(), ctx.org.id, actor, String(userId))) === "deleted" ? "User deleted. Their old messages and tasks now show as “Deleted user”." : "Removed from the organisation. They also use another organisation, so their account stays there."));
}

/** Finish a "Delete my account" request: remove the person's personal data (their messages and tasks stay). */
export async function erasePersonalDataAction(userId: string): Promise<R> {
  const { ctx, actor } = await ctxFor("members.manage");
  return attempt(async () => {
    await erasePersonalData(getDb(), String(userId), { orgId: ctx.org.id, actorUserId: actor.userId });
    return "Personal data removed. They now show as “Deleted user”.";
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
  return { ok: true, message: on ? "Everyone must now set up two-step sign-in the next time they open JD Connect." : "Two-step sign-in is optional again." };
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
  await dropOrphanPushDevices(getDb(), ctx.user.id); // that phone's push token went with its session
  await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "auth.session_revoked", targetType: "session", targetId: id, ipAddress: await clientIp() });
  revalidatePath("/settings/security");
  return { ok: true, message: "Signed out of that device." };
}

export async function revokeMyOtherSessions(): Promise<R> {
  const ctx = await requireOrg({ allowMissing2fa: true });
  const gone = await getDb().delete(schema.sessions).where(and(eq(schema.sessions.userId, ctx.user.id), ne(schema.sessions.id, ctx.session.id))).returning({ id: schema.sessions.id });
  // Phones on those sessions went with them. Phones registered before push tokens were tied to a session can't be
  // told apart, so they go too (this phone, if it's one of them, registers again next time the app opens).
  await getDb()
    .delete(schema.mobileDevices)
    .where(and(eq(schema.mobileDevices.userId, ctx.user.id), isNull(schema.mobileDevices.sessionId)));
  await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "auth.other_sessions_revoked", data: { sessions: gone.length }, ipAddress: await clientIp() });
  revalidatePath("/settings/security");
  return { ok: true, message: gone.length ? `Signed out of ${gone.length} other device(s).` : "No other devices were signed in." };
}

// ---------- bulk (Members → select several) ----------

type BulkOp = { kind: "role"; role: string } | { kind: "team"; teamId: string } | { kind: "deactivate" } | { kind: "reactivate" };

/** Same rules as the one-person actions (owners only by owners, never yourself), applied to each selected person. */
export async function bulkMembersAction(userIds: string[], op: BulkOp): Promise<R> {
  const { ctx, actor } = await ctxFor("members.manage");
  const ids = [...new Set(userIds)].filter((id) => id !== ctx.user.id).slice(0, 500);
  if (!ids.length) return { ok: false, error: "Select at least one person other than yourself." };
  const db = getDb();
  let done = 0;
  const problems: string[] = [];
  if (op.kind === "team") {
    const team = await db.query.teams.findFirst({ where: and(eq(schema.teams.id, op.teamId), eq(schema.teams.organizationId, ctx.org.id)), columns: { id: true, name: true } });
    if (!team) return { ok: false, error: "That team doesn’t exist any more." };
    const members = await db.select({ userId: schema.members.userId }).from(schema.members).where(and(eq(schema.members.organizationId, ctx.org.id), inArray(schema.members.userId, ids)));
    const rows = await withOrg(ctx.org.id, (tx) =>
      tx.insert(schema.teamMembers).values(members.map((m) => ({ organizationId: ctx.org.id, teamId: team.id, userId: m.userId, role: "member" as const }))).onConflictDoNothing().returning({ userId: schema.teamMembers.userId }),
    );
    await audit(db, { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "team.members_added", targetType: "team", targetId: team.id, data: { userIds: rows.map((r) => r.userId) }, ipAddress: actor.ip });
    revalidatePath("/settings/members");
    revalidatePath("/settings/teams");
    return { ok: true, message: `Added ${rows.length} ${rows.length === 1 ? "person" : "people"} to ${team.name}${members.length > rows.length ? ` (${members.length - rows.length} already there)` : ""}.` };
  }
  for (const id of ids) {
    try {
      if (op.kind === "role") await changeRole(db, ctx.org.id, actor, id, op.role);
      else if (op.kind === "deactivate") await deactivateMember(db, ctx.org.id, actor, id);
      else await reactivateMember(db, ctx.org.id, actor, id);
      done++;
    } catch (e) {
      if (e instanceof PeopleError) problems.push(e.message);
      else throw e;
    }
  }
  revalidatePath("/settings/members");
  const what = op.kind === "role" ? `Changed ${done} to ${ROLE_LABELS[op.role as Role] ?? op.role}` : op.kind === "deactivate" ? `Deactivated ${done}` : `Reactivated ${done}`;
  const skipped = problems.length ? ` Skipped ${problems.length}: ${[...new Set(problems)].join("; ")}` : "";
  return done ? { ok: true, message: `${what}.${skipped}` } : { ok: false, error: `Nothing changed.${skipped}` };
}

// ---------- security: remind people to set up 2FA, session timeout ----------

/** Security → "Remind them": in-app + push + email to everyone active who hasn't set up two-step sign-in. Once a day. */
export async function remindTwoFactorAction(): Promise<R> {
  const { ctx, actor } = await ctxFor("security.manage");
  const db = getDb();
  const recent = await db.query.auditLog.findFirst({
    where: and(eq(schema.auditLog.organizationId, ctx.org.id), eq(schema.auditLog.action, "security.2fa_reminded"), gt(schema.auditLog.createdAt, new Date(Date.now() - 864e5))),
    columns: { id: true },
  });
  if (recent) return { ok: false, error: "A reminder already went out in the last 24 hours." };
  const people = await db
    .select({ userId: schema.users.id, email: schema.users.email, name: schema.users.name })
    .from(schema.members)
    .innerJoin(schema.users, eq(schema.users.id, schema.members.userId))
    .where(and(eq(schema.members.organizationId, ctx.org.id), isNull(schema.members.deactivatedAt), sql`coalesce(${schema.users.twoFactorEnabled}, false) = false`));
  if (!people.length) return { ok: true, message: "Everyone has already set it up." };
  const settings = await db.query.orgSettings.findFirst({ where: eq(schema.orgSettings.organizationId, ctx.org.id), columns: { require2fa: true } });
  const title = settings?.require2fa ? `${ctx.org.name} requires two-step sign-in` : "Please turn on two-step sign-in";
  const body = "It takes about a minute with an authenticator app: Settings → Security on the web, or You → Two-step sign-in in the phone app.";
  const rows = await withOrg(ctx.org.id, (tx) =>
    tx.insert(schema.notifications).values(people.map((p) => ({ organizationId: ctx.org.id, userId: p.userId, kind: "system.2fa_reminder", priority: "normal" as const, title, body, url: "/settings/security" }))).returning({ id: schema.notifications.id }),
  );
  try {
    await notificationsQueue().addBulk(rows.map((r) => ({ name: "deliver", data: { notificationId: r.id } })));
  } catch (err) {
    logError("web", "2fa reminder push failed", err);
  }
  let emailed = 0;
  for (const p of people) {
    try {
      await sendMail({ to: p.email, subject: title, text: `Hi ${p.name?.split(" ")[0] || "there"},\n\n${ctx.user.name || "An admin"} asked everyone in ${ctx.org.name} to turn on two-step sign-in on JD Connect.\n\n${body}\n\n${appUrl("/settings/security")}\n` });
      emailed++;
    } catch (err) {
      logError("web", "2fa reminder email failed", err, { to: p.email });
    }
  }
  await audit(db, { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "security.2fa_reminded", targetType: "organization", targetId: ctx.org.id, data: { people: people.length, emailed }, ipAddress: actor.ip });
  return { ok: true, message: `Reminded ${people.length} ${people.length === 1 ? "person" : "people"} (in the app${emailed ? ` and by email` : ""}).` };
}

const SESSION_TIMEOUTS = [1, 7, 14, 30] as const;

/** Security → Session timeout: sign people out after this many days without using that device. */
export async function setSessionTimeout(days: number): Promise<R> {
  const { ctx, actor } = await ctxFor("security.manage");
  if (!(SESSION_TIMEOUTS as readonly number[]).includes(days)) return { ok: false, error: "Pick 1, 7, 14 or 30 days." };
  const value = days === 30 ? null : days; // 30 = the normal limit
  await withOrg(ctx.org.id, (tx) =>
    tx.insert(schema.orgSettings).values({ organizationId: ctx.org.id, sessionTimeoutDays: value, updatedBy: ctx.user.id }).onConflictDoUpdate({ target: schema.orgSettings.organizationId, set: { sessionTimeoutDays: value, updatedAt: new Date(), updatedBy: ctx.user.id } }),
  );
  await audit(db(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "security.session_timeout", targetType: "organization", targetId: ctx.org.id, data: { days }, ipAddress: actor.ip });
  revalidatePath("/settings/security");
  return { ok: true, message: days === 1 ? "People are signed out after a day without using a device." : `People are signed out after ${days} days without using a device.` };
}
const db = () => getDb();

// ---------- invite link (/join/<token>) ----------

export type InviteLinkState = { url: string | null; domains: string[] };
type InviteLinkOp = "enable" | "disable" | "reset" | { domains: string };
const linkState = (l: InviteLink): InviteLinkState => ({ url: l.token ? appUrl(`/join/${l.token}`) : null, domains: l.domains });

/** Members → Invite people → Invite link, and the wizard's "Or share a link": turn on / off, reset, allowed domains. */
export async function inviteLinkAction(op: InviteLinkOp): Promise<{ ok: true; link: InviteLinkState; message: string } | { ok: false; error: string }> {
  const { ctx, actor } = await ctxFor("members.invite");
  const isDomains = typeof op === "object" && op !== null && typeof op.domains === "string";
  if (!isDomains && op !== "enable" && op !== "disable" && op !== "reset") return { ok: false, error: "Unknown change" };
  try {
    const l = await updateInviteLink(getDb(), ctx.org.id, actor, isDomains ? { kind: "domains", domains: (op as { domains: string }).domains } : { kind: op as "enable" | "disable" | "reset" });
    revalidatePath("/settings/members");
    const message = isDomains
      ? l.domains.length ? `Only ${l.domains.map((d) => `@${d}`).join(", ")} emails can join with the link.` : "Anyone with the link can join."
      : { enable: "Invite link is on — anyone with it can join as Member.", disable: "Invite link is off — it no longer works.", reset: "New link made — the old one no longer works." }[op as "enable" | "disable" | "reset"];
    return { ok: true, link: linkState(l), message };
  } catch (e) {
    if (e instanceof PeopleError) return { ok: false, error: e.message };
    throw e;
  }
}
