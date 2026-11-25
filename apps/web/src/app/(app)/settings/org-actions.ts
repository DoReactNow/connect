"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { audit, getDb, isAdminRole, schema, withOrg } from "@connect/db";
import { checkIpAccess, formatCidr, invalidateIpCache } from "@connect/db/access";
import { TIMEZONES } from "@connect/shared";
import { clientIp } from "@/lib/access";
import { requireOrg } from "@/lib/session";

type R = { ok: true; message?: string } | { ok: false; error: string };
const tzOk = (tz: string) => TIMEZONES.some((t) => t.id === tz);

async function requireAdmin() {
  const ctx = await requireOrg();
  if (!isAdminRole(ctx.role)) throw new Error("Only owners and admins can change this");
  return ctx;
}

// ---------- personal ----------

export async function savePersonal(form: FormData): Promise<R> {
  const { org, user } = await requireOrg();
  const tz = String(form.get("timezone") ?? "");
  if (!tzOk(tz)) return { ok: false, error: "Pick a time zone from the list" };
  const title = String(form.get("title") ?? "").trim().slice(0, 80) || null;
  const db = getDb();
  await db.insert(schema.userPrefs).values({ userId: user.id, timezone: tz }).onConflictDoUpdate({ target: schema.userPrefs.userId, set: { timezone: tz, updatedAt: new Date() } });
  await withOrg(org.id, (tx) =>
    tx.insert(schema.memberProfiles).values({ organizationId: org.id, userId: user.id, title }).onConflictDoUpdate({ target: [schema.memberProfiles.organizationId, schema.memberProfiles.userId], set: { title, updatedAt: new Date() } }),
  );
  revalidatePath("/", "layout");
  return { ok: true, message: "Saved. Dates and reminders now use this time zone." };
}

export async function saveTaskNotificationPrefs(form: FormData): Promise<R> {
  const { org, user } = await requireOrg();
  const v = (k: string) => form.get(k) === "on";
  const values = { taskAssigned: v("taskAssigned"), taskDueSoon: v("taskDueSoon"), taskOverdue: v("taskOverdue"), taskComments: v("taskComments"), taskReview: v("taskReview"), updatedAt: new Date() };
  await withOrg(org.id, (tx) =>
    tx.insert(schema.notificationPrefs).values({ organizationId: org.id, userId: user.id, ...values }).onConflictDoUpdate({ target: [schema.notificationPrefs.organizationId, schema.notificationPrefs.userId], set: values }),
  );
  revalidatePath("/settings/notifications");
  return { ok: true, message: "Saved." };
}

// ---------- teams + locations ----------

export async function saveLocation(form: FormData): Promise<R> {
  const { org, user } = await requireAdmin();
  const id = String(form.get("id") ?? "");
  const name = String(form.get("name") ?? "").trim().slice(0, 60);
  const tz = String(form.get("timezone") ?? "Asia/Kolkata");
  if (!name) return { ok: false, error: "Give the location a name" };
  if (!tzOk(tz)) return { ok: false, error: "Pick a time zone" };
  try {
    await withOrg(org.id, (tx) => (id ? tx.update(schema.locations).set({ name, timezone: tz }).where(eq(schema.locations.id, id)) : tx.insert(schema.locations).values({ organizationId: org.id, name, timezone: tz })));
  } catch {
    return { ok: false, error: "A location with this name already exists" };
  }
  await audit(getDb(), { organizationId: org.id, actorUserId: user.id, action: "org.location_saved", data: { name } });
  revalidatePath("/settings/teams");
  return { ok: true, message: "Saved." };
}

export async function deleteLocation(id: string): Promise<R> {
  const { org, user } = await requireAdmin();
  await withOrg(org.id, (tx) => tx.delete(schema.locations).where(eq(schema.locations.id, id)));
  invalidateIpCache(org.id);
  await audit(getDb(), { organizationId: org.id, actorUserId: user.id, action: "org.location_deleted", targetId: id });
  revalidatePath("/settings/teams");
  return { ok: true };
}

export async function saveTeam(input: { id?: string; name: string; description?: string; locationId?: string | null; members: { userId: string; role: "member" | "manager" }[] }): Promise<R> {
  const { org, user } = await requireAdmin();
  const name = input.name.trim().slice(0, 60);
  if (!name) return { ok: false, error: "Give the team a name" };
  try {
    await withOrg(org.id, async (tx) => {
      let id = input.id;
      const values = { name, description: input.description?.trim().slice(0, 300) || null, locationId: input.locationId || null };
      if (id) await tx.update(schema.teams).set(values).where(eq(schema.teams.id, id));
      else [{ id }] = (await tx.insert(schema.teams).values({ organizationId: org.id, ...values }).returning({ id: schema.teams.id })) as [{ id: string }];
      const valid = (await tx.select({ u: schema.members.userId }).from(schema.members).where(and(eq(schema.members.organizationId, org.id), inArray(schema.members.userId, input.members.map((m) => m.userId).concat("-"))))).map((r) => r.u);
      await tx.delete(schema.teamMembers).where(eq(schema.teamMembers.teamId, id!));
      const rows = input.members.filter((m) => valid.includes(m.userId));
      if (rows.length) await tx.insert(schema.teamMembers).values(rows.map((m) => ({ organizationId: org.id, teamId: id!, userId: m.userId, role: m.role === "manager" ? "manager" : "member" })));
    });
  } catch {
    return { ok: false, error: "A team with this name already exists" };
  }
  await audit(getDb(), { organizationId: org.id, actorUserId: user.id, action: "org.team_saved", data: { name } });
  revalidatePath("/settings/teams");
  return { ok: true, message: "Saved." };
}

export async function deleteTeam(id: string): Promise<R> {
  const { org, user } = await requireAdmin();
  await withOrg(org.id, (tx) => tx.delete(schema.teams).where(eq(schema.teams.id, id)));
  await audit(getDb(), { organizationId: org.id, actorUserId: user.id, action: "org.team_deleted", targetId: id });
  revalidatePath("/settings/teams");
  return { ok: true };
}

/** Admin sets someone's location and job title. */
export async function saveMemberProfile(userId: string, locationId: string | null, title: string | null): Promise<R> {
  const { org } = await requireAdmin();
  await withOrg(org.id, (tx) =>
    tx
      .insert(schema.memberProfiles)
      .values({ organizationId: org.id, userId, locationId: locationId || null, title: title?.trim().slice(0, 80) || null })
      .onConflictDoUpdate({ target: [schema.memberProfiles.organizationId, schema.memberProfiles.userId], set: { locationId: locationId || null, title: title?.trim().slice(0, 80) || null, updatedAt: new Date() } }),
  );
  invalidateIpCache(org.id);
  revalidatePath("/settings/teams");
  return { ok: true };
}

// ---------- IP access ----------

export async function saveIpPolicy(form: FormData): Promise<R> {
  const { org, user, role } = await requireAdmin();
  const mode = form.get("ipMode") === "allowlist" ? "allowlist" : "off";
  const roles = form.getAll("exemptRoles").map(String).filter((r) => ["owner", "admin", "manager", "member", "guest"].includes(r));
  if (!roles.includes("owner")) roles.push("owner"); // owners can never be locked out
  const people = form.getAll("exemptUserIds").map(String);
  const values = { ipMode: mode, ipExemptRoles: roles, ipExemptUserIds: people, updatedAt: new Date(), updatedBy: user.id };
  await withOrg(org.id, (tx) =>
    tx.insert(schema.orgSettings).values({ organizationId: org.id, ...values }).onConflictDoUpdate({ target: schema.orgSettings.organizationId, set: values }),
  );
  invalidateIpCache(org.id);
  // Don't let an admin lock themselves out by accident
  const ip = await clientIp();
  const me = await checkIpAccess(getDb(), org.id, user.id, role, ip);
  if (!me.allowed) {
    await withOrg(org.id, (tx) => tx.update(schema.orgSettings).set({ ipExemptUserIds: [...new Set([...people, user.id])] }).where(eq(schema.orgSettings.organizationId, org.id)));
    invalidateIpCache(org.id);
  }
  await audit(getDb(), { organizationId: org.id, actorUserId: user.id, action: "access.ip_policy_saved", ipAddress: ip, data: { mode, roles, people: people.length } });
  revalidatePath("/settings/access");
  return { ok: true, message: me.allowed ? "Saved." : "Saved. Your current network isn't on the list, so you were added to the exemptions to keep you from being locked out." };
}

/** Office network lock (docs/OFFICE_NETWORK_LOCK.md): only this organisation on its own office networks. */
export async function saveOfficeLock(form: FormData): Promise<R> {
  const { org, user } = await requireAdmin();
  const on = form.get("officeLock") === "on";
  if (on) {
    const allow = await withOrg(org.id, (tx) => tx.select({ id: schema.ipRules.id }).from(schema.ipRules).where(and(eq(schema.ipRules.organizationId, org.id), eq(schema.ipRules.kind, "allow"), eq(schema.ipRules.enabled, true))));
    if (!allow.length) return { ok: false, error: "Add your office network as an Allow rule below first — the lock only works on those addresses." };
  }
  const values = { officeLock: on, updatedAt: new Date(), updatedBy: user.id };
  await withOrg(org.id, (tx) => tx.insert(schema.orgSettings).values({ organizationId: org.id, ...values }).onConflictDoUpdate({ target: schema.orgSettings.organizationId, set: values }));
  invalidateIpCache(org.id);
  await audit(getDb(), { organizationId: org.id, actorUserId: user.id, action: "access.office_lock_saved", ipAddress: await clientIp(), data: { on } });
  revalidatePath("/settings/access");
  return { ok: true, message: on ? `On — from your office networks only ${org.name} can be used. Applies within 30 seconds.` : "Off." };
}

export async function addIpRule(form: FormData): Promise<R> {
  const { org, user } = await requireAdmin();
  const kind = form.get("kind") === "block" ? "block" : "allow";
  const cidr = formatCidr(String(form.get("cidr") ?? ""));
  if (!cidr) return { ok: false, error: "Enter an IP address (e.g. 203.0.113.7) or a range (e.g. 203.0.113.0/24)" };
  const label = String(form.get("label") ?? "").trim().slice(0, 60) || null;
  const locationId = String(form.get("locationId") ?? "") || null;
  await withOrg(org.id, (tx) => tx.insert(schema.ipRules).values({ organizationId: org.id, kind, cidr, label, locationId, createdBy: user.id }));
  invalidateIpCache(org.id);
  await audit(getDb(), { organizationId: org.id, actorUserId: user.id, action: "access.ip_rule_added", data: { kind, cidr, label } });
  revalidatePath("/settings/access");
  return { ok: true, message: `${kind === "allow" ? "Allowed" : "Blocked"} ${cidr}.` };
}

export async function deleteIpRule(id: string): Promise<R> {
  const { org, user } = await requireAdmin();
  await withOrg(org.id, (tx) => tx.delete(schema.ipRules).where(eq(schema.ipRules.id, id)));
  invalidateIpCache(org.id);
  await audit(getDb(), { organizationId: org.id, actorUserId: user.id, action: "access.ip_rule_removed", targetId: id });
  revalidatePath("/settings/access");
  return { ok: true };
}

export async function toggleIpRule(id: string, enabled: boolean): Promise<R> {
  const { org, user } = await requireAdmin();
  await withOrg(org.id, (tx) => tx.update(schema.ipRules).set({ enabled }).where(eq(schema.ipRules.id, id)));
  invalidateIpCache(org.id);
  await audit(getDb(), { organizationId: org.id, actorUserId: user.id, action: "access.ip_rule_toggled", targetId: id, data: { enabled } });
  revalidatePath("/settings/access");
  return { ok: true };
}

// ---------- tasks ----------

export async function saveTaskPrefix(form: FormData): Promise<R> {
  const { org } = await requireAdmin();
  const prefix = String(form.get("prefix") ?? "").trim().toUpperCase();
  if (!/^[A-Z]{1,6}$/.test(prefix)) return { ok: false, error: "Use 1–6 letters, e.g. JD" };
  await withOrg(org.id, (tx) => tx.insert(schema.orgSettings).values({ organizationId: org.id, taskPrefix: prefix }).onConflictDoUpdate({ target: schema.orgSettings.organizationId, set: { taskPrefix: prefix, updatedAt: new Date() } }));
  revalidatePath("/settings/tasks");
  return { ok: true, message: `Tasks are now numbered ${prefix}-1, ${prefix}-2, …` };
}

// ---------- phone app ----------

export async function saveAppLockPolicy(form: FormData): Promise<R> {
  const { org, user } = await requireAdmin();
  const appLock = form.get("appLock") === "off" ? "off" : "allowed";
  await withOrg(org.id, (tx) => tx.insert(schema.orgSettings).values({ organizationId: org.id, appLock }).onConflictDoUpdate({ target: schema.orgSettings.organizationId, set: { appLock, updatedAt: new Date() } }));
  await audit(getDb(), { organizationId: org.id, actorUserId: user.id, action: "access.app_lock_saved", data: { appLock } });
  revalidatePath("/settings/access");
  return { ok: true, message: appLock === "off" ? "App lock is switched off for everyone." : "People can switch on App lock in the phone app." };
}

// ---------- appearance ----------

/** Light / Dark / System — saved to the person so it follows them to every browser and the phone app. */
export async function saveTheme(theme: string): Promise<R> {
  const { user } = await requireOrg();
  const t = theme === "light" || theme === "dark" ? theme : "system";
  await getDb().insert(schema.userPrefs).values({ userId: user.id, theme: t }).onConflictDoUpdate({ target: schema.userPrefs.userId, set: { theme: t, updatedAt: new Date() } });
  return { ok: true };
}
