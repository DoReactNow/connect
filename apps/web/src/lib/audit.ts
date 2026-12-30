import "server-only";
import { alias } from "drizzle-orm/pg-core";
import { and, desc, eq, gte, like, type SQL } from "drizzle-orm";
import { getDb, schema } from "@connect/db";

/** Plain-language names for audit actions; unknown ones show as-is. */
export const AUDIT_LABELS: Record<string, string> = {
  "auth.sign_in": "Signed in",
  "auth.session_revoked": "Signed out a device",
  "auth.other_sessions_revoked": "Signed out all other devices",
  "member.joined": "Joined",
  "member.role_changed": "Changed role",
  "member.deactivated": "Deactivated member",
  "member.reactivated": "Reactivated member",
  "member.removed": "Removed member",
  "member.deleted": "Deleted user",
  "chat.conversation_deleted": "Deleted a channel or group",
  "org.domain_added": "Added a company email domain",
  "access.office_lock_saved": "Changed the office network lock",
  "access.office_lock_blocked": "Refused on the office network",
  "org.domain_removed": "Removed a company email domain",
  "leads.access_changed": "Changed lead access",
  "leads.access_reset": "Reset lead access",
  "leads.export": "Downloaded leads",
  "leads.deleted": "Deleted a lead",
  "member.signed_out": "Signed member out everywhere",
  "member.availability": "Changed availability",
  "members.csv_imported": "Imported people (CSV)",
  "invite.created": "Invited",
  "invite.resent": "Resent invite",
  "invite.revoked": "Revoked invite",
  "security.2fa_enabled": "Turned on 2FA",
  "security.2fa_disabled": "Turned off 2FA",
  "security.2fa_reset": "Reset member’s 2FA",
  "security.2fa_required": "Required 2FA for everyone",
  "security.2fa_optional": "Made 2FA optional",
  "security.audit_exported": "Exported the audit log",
  "org.created": "Created organisation",
  "org.team_saved": "Saved team",
  "org.team_deleted": "Deleted team",
  "org.location_saved": "Saved location",
  "org.location_deleted": "Deleted location",
  "feature.toggled": "Switched a feature",
  "access.ip_policy_saved": "Changed IP policy",
  "access.ip_rule_added": "Added IP rule",
  "access.ip_rule_removed": "Removed IP rule",
  "access.ip_rule_toggled": "Switched IP rule",
  "access.ip_blocked": "Blocked by IP rules",
  "access.app_lock_saved": "Changed app lock",
  "leads.secret_viewed": "Viewed a site secret",
  "leads.secret_regenerated": "Regenerated a site secret",
  "leads.settings_updated": "Changed lead settings",
  "leads.source_updated": "Changed a lead source",
  "chat.settings_updated": "Changed chat settings",
  "chat.channel_created": "Created channel",
  "chat.channel_updated": "Changed channel",
};

export const AUDIT_GROUPS = [
  { key: "auth", label: "Sign-ins & devices" },
  { key: "member", label: "Members" },
  { key: "invite", label: "Invites" },
  { key: "security", label: "Security" },
  { key: "access", label: "IP access" },
  { key: "org", label: "Organisation" },
  { key: "leads", label: "Leads" },
  { key: "chat", label: "Chat" },
] as const;

export type AuditFilter = { actor?: string; group?: string; days?: number };

export function parseAuditFilter(sp: Record<string, string | string[] | undefined>): AuditFilter {
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const days = Number(one("days") ?? 30);
  const group = one("what");
  return { actor: one("who") || undefined, group: AUDIT_GROUPS.some((g) => g.key === group) ? group : undefined, days: [1, 7, 30, 90, 365].includes(days) ? days : 30 };
}

/** Audit entries for one organisation, newest first. */
export async function auditEntries(orgId: string, f: AuditFilter, limit = 200) {
  const target = alias(schema.users, "target_user");
  const where: SQL[] = [eq(schema.auditLog.organizationId, orgId)];
  if (f.actor) where.push(eq(schema.auditLog.actorUserId, f.actor));
  if (f.group) where.push(like(schema.auditLog.action, f.group === "member" ? "member%" : `${f.group}.%`));
  if (f.days) where.push(gte(schema.auditLog.createdAt, new Date(Date.now() - f.days * 864e5)));
  const rows = await getDb()
    .select({
      id: schema.auditLog.id,
      action: schema.auditLog.action,
      at: schema.auditLog.createdAt,
      ip: schema.auditLog.ipAddress,
      targetType: schema.auditLog.targetType,
      targetId: schema.auditLog.targetId,
      data: schema.auditLog.data,
      actorName: schema.users.name,
      actorEmail: schema.users.email,
      targetName: target.name,
      targetEmail: target.email,
    })
    .from(schema.auditLog)
    .leftJoin(schema.users, eq(schema.users.id, schema.auditLog.actorUserId))
    .leftJoin(target, eq(target.id, schema.auditLog.targetId))
    .where(and(...where))
    .orderBy(desc(schema.auditLog.createdAt))
    .limit(limit);
  return rows.map((r) => ({ ...r, label: AUDIT_LABELS[r.action] ?? r.action, target: describeTarget(r) }));
}

function describeTarget(r: { action: string; targetType: string | null; targetId: string | null; data: Record<string, unknown> | null; targetName: string | null; targetEmail: string | null }) {
  const d = r.data ?? {};
  const s = (k: string) => (typeof d[k] === "string" ? (d[k] as string) : null);
  const who = r.targetName || r.targetEmail;
  if (r.action === "member.role_changed") return `${who ?? "?"}: ${s("from")} → ${s("to")}`;
  if (r.action.startsWith("invite.")) return [s("email"), s("role")].filter(Boolean).join(" · ");
  if (who) return who;
  if (s("email")) return s("email")!;
  if (s("name")) return s("name")!;
  if (s("cidr")) return s("cidr")!;
  if (r.targetType === "organization") return "Organisation";
  return r.targetId ? r.targetId.slice(0, 12) : "—";
}
