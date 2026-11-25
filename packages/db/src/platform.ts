/**
 * Platform dashboard (2026-11-26, Amit): how Connect as a product is doing across every organisation — sign-ups,
 * activity, what each company set up. Only for platform admins (PLATFORM_ADMIN_EMAILS, else SEED_OWNER_EMAIL).
 * Reads counts and names only — never message text, lead details or files. Uses the owner connection (no tenant
 * guard), so it must never be reachable by ordinary users.
 */
import { eq, sql } from "drizzle-orm";
import type { Db, Tx } from "./index";
import * as schema from "./schema/index";

/** Emails allowed into /platform (comma-separated env), lower-case. */
export function platformAdminEmails(env: Record<string, string | undefined> = process.env): string[] {
  const raw = env.PLATFORM_ADMIN_EMAILS || env.SEED_OWNER_EMAIL || "";
  return raw.split(",").map((e) => e.trim().toLowerCase()).filter((e) => e.includes("@"));
}
export const isPlatformAdmin = (email: string | null | undefined, env?: Record<string, string | undefined>) => Boolean(email) && platformAdminEmails(env).includes(email!.toLowerCase());

/**
 * The platform owner (Amit, 2026-11-26) is protected in every organisation they belong to: automatically in every
 * channel (public and private — not other people's DMs or groups) and nobody can remove, deactivate or change them.
 */
export async function isPlatformOwnerUser(db: Db | Tx, userId: string): Promise<boolean> {
  if (!userId || !platformAdminEmails().length) return false;
  const u = await db.query.users.findFirst({ where: eq(schema.users.id, userId), columns: { email: true } });
  return isPlatformAdmin(u?.email);
}

type Row = Record<string, unknown>;
const rows = async <T extends Row>(db: Db, q: ReturnType<typeof sql>) => (await db.execute(q)) as unknown as T[];
const num = (v: unknown) => Number(v ?? 0);

export async function platformOverview(db: Db) {
  const [t] = await rows<Row>(db, sql`
    select
      (select count(*) from organizations) as orgs,
      (select count(*) from organizations where created_at > now() - interval '7 days') as orgs_7d,
      (select count(*) from organizations where created_at > now() - interval '30 days') as orgs_30d,
      (select count(distinct user_id) from members where deactivated_at is null) as people,
      (select count(*) from users where created_at > now() - interval '7 days') as users_7d,
      (select count(distinct user_id) from members where last_active_at > now() - interval '1 day') as dau,
      (select count(distinct user_id) from members where last_active_at > now() - interval '7 days') as wau,
      (select count(distinct user_id) from members where last_active_at > now() - interval '30 days') as mau,
      (select count(*) from messages where created_at > now() - interval '7 days' and deleted_at is null) as messages_7d,
      (select count(*) from messages where created_at > now() - interval '14 days' and created_at <= now() - interval '7 days' and deleted_at is null) as messages_prev_7d,
      (select count(*) from tasks where created_at > now() - interval '7 days') as tasks_7d,
      (select count(*) from leads where received_at > now() - interval '7 days' and not test) as leads_7d,
      (select count(*) from conversations where kind in ('channel','private') and archived_at is null) as channels,
      (select count(*) from mobile_devices where last_seen_at > now() - interval '30 days' and platform = 'ios') as ios_30d,
      (select count(*) from mobile_devices where last_seen_at > now() - interval '30 days' and platform = 'android') as android_30d,
      (select count(distinct user_id) from sessions where expires_at > now() and user_agent ilike '%Electron%') as desktop_now,
      (select count(distinct user_id) from sessions where expires_at > now() and user_agent not ilike '%Electron%' and user_agent not ilike '%okhttp%' and user_agent not ilike '%Expo%' and user_agent not ilike '%CFNetwork%') as web_now
  `);
  const o = t ?? {};
  return {
    orgs: num(o.orgs), orgs7d: num(o.orgs_7d), orgs30d: num(o.orgs_30d), people: num(o.people), users7d: num(o.users_7d),
    dau: num(o.dau), wau: num(o.wau), mau: num(o.mau), messages7d: num(o.messages_7d), messagesPrev7d: num(o.messages_prev_7d),
    tasks7d: num(o.tasks_7d), leads7d: num(o.leads_7d), channels: num(o.channels),
    devices: { ios: num(o.ios_30d), android: num(o.android_30d), desktop: num(o.desktop_now), web: num(o.web_now) },
  };
}

/** Last `days` days: new organisations, new people, messages, active people per day (India time). */
export async function platformDaily(db: Db, days = 30) {
  const r = await rows<Row>(db, sql`
    with d as (select generate_series((now() at time zone 'Asia/Kolkata')::date - (${days}::int - 1), (now() at time zone 'Asia/Kolkata')::date, interval '1 day')::date as day)
    select to_char(d.day, 'YYYY-MM-DD') as day,
      (select count(*) from organizations o where (o.created_at at time zone 'Asia/Kolkata')::date = d.day) as orgs,
      (select count(*) from users u where (u.created_at at time zone 'Asia/Kolkata')::date = d.day) as users,
      (select count(*) from messages m where (m.created_at at time zone 'Asia/Kolkata')::date = d.day and m.deleted_at is null) as messages,
      (select count(distinct m.author_id) from messages m where (m.created_at at time zone 'Asia/Kolkata')::date = d.day) as active
    from d order by d.day`);
  return r.map((x) => ({ day: String(x.day), orgs: num(x.orgs), users: num(x.users), messages: num(x.messages), active: num(x.active) }));
}

export type PlatformOrg = Awaited<ReturnType<typeof platformOrgs>>[number];

/** Every organisation with its size, plan, activity and what it set up. */
export async function platformOrgs(db: Db) {
  const r = await rows<Row>(db, sql`
    select o.id, o.name, o.slug, o.created_at, o.metadata,
      coalesce(b.plan, 'free') as plan, coalesce(b.exempt, false) as exempt,
      (select count(*) from members m where m.organization_id = o.id and m.deactivated_at is null) as members,
      (select count(*) from members m where m.organization_id = o.id and m.deactivated_at is null and m.last_active_at > now() - interval '7 days') as active_7d,
      (select max(m.last_active_at) from members m where m.organization_id = o.id) as last_active,
      (select u.email from members m join users u on u.id = m.user_id where m.organization_id = o.id and m.role = 'owner' order by m.created_at limit 1) as owner_email,
      (select count(*) from messages x where x.organization_id = o.id and x.created_at > now() - interval '30 days' and x.deleted_at is null) as messages_30d,
      (select count(*) from conversations c where c.organization_id = o.id and c.kind in ('channel','private') and c.archived_at is null) as channels,
      (select count(*) from projects p where p.organization_id = o.id and p.archived_at is null) as projects,
      (select count(*) from tasks t where t.organization_id = o.id and t.created_at > now() - interval '30 days') as tasks_30d,
      (select count(*) from leads l where l.organization_id = o.id and l.received_at > now() - interval '30 days' and not l.test) as leads_30d,
      (select count(*) from invitations i where i.organization_id = o.id and i.status = 'pending') as invites_pending,
      (select coalesce(array_agg(f.feature order by f.feature), '{}') from org_features f where f.organization_id = o.id and f.enabled) as features
    from organizations o left join org_billing b on b.organization_id = o.id
    order by o.created_at desc`);
  return r.map((x) => {
    let meta: { template?: string; teamSize?: string | null; industry?: string | null } = {};
    try { meta = x.metadata ? JSON.parse(String(x.metadata)) : {}; } catch { /* old rows */ }
    const lastActive = x.last_active ? new Date(String(x.last_active)) : null;
    const members = num(x.members), active = num(x.active_7d);
    return {
      id: String(x.id), name: String(x.name), slug: String(x.slug), createdAt: new Date(String(x.created_at)),
      template: meta.template ?? null, teamSize: meta.teamSize ?? null, industry: meta.industry ?? null,
      plan: String(x.plan), exempt: Boolean(x.exempt), ownerEmail: x.owner_email ? String(x.owner_email) : null,
      members, active7d: active, lastActive, messages30d: num(x.messages_30d), channels: num(x.channels), projects: num(x.projects),
      tasks30d: num(x.tasks_30d), leads30d: num(x.leads_30d), invitesPending: num(x.invites_pending), features: (x.features as string[]) ?? [],
      // healthy = people came back this week; at risk = nobody for 14+ days; new = under 7 days old
      health: (Date.now() - new Date(String(x.created_at)).getTime() < 7 * 86400000 ? "new" : !lastActive || Date.now() - lastActive.getTime() > 14 * 86400000 ? "at_risk" : active >= Math.max(1, Math.ceil(members * 0.3)) ? "healthy" : "quiet") as "new" | "healthy" | "quiet" | "at_risk",
    };
  });
}

/** One organisation in more detail: channel and project names (not their contents), roles, weekly activity. */
export async function platformOrgDetail(db: Db, orgId: string) {
  const roles = await rows<Row>(db, sql`select role, count(*) as n from members where organization_id = ${orgId} and deactivated_at is null group by role order by count(*) desc`);
  const channels = await rows<Row>(db, sql`
    select c.name, c.kind, (select count(*) from conversation_members cm where cm.conversation_id = c.id) as members,
      (select count(*) from messages m where m.conversation_id = c.id and m.created_at > now() - interval '30 days' and m.deleted_at is null) as messages_30d
    from conversations c where c.organization_id = ${orgId} and c.kind in ('channel','private') and c.archived_at is null
    order by messages_30d desc, c.name limit 40`);
  const projects = await rows<Row>(db, sql`
    select p.name, (select count(*) from tasks t where t.project_id = p.id and t.deleted_at is null) as tasks,
      (select count(*) from tasks t where t.project_id = p.id and t.completed_at is not null and t.deleted_at is null) as done
    from projects p where p.organization_id = ${orgId} and p.archived_at is null order by tasks desc, p.name limit 40`);
  const weekly = await rows<Row>(db, sql`
    with w as (select generate_series(date_trunc('week', now()) - interval '11 weeks', date_trunc('week', now()), interval '1 week') as wk)
    select to_char(w.wk, 'YYYY-MM-DD') as week,
      (select count(*) from messages m where m.organization_id = ${orgId} and m.created_at >= w.wk and m.created_at < w.wk + interval '1 week' and m.deleted_at is null) as messages,
      (select count(distinct m.author_id) from messages m where m.organization_id = ${orgId} and m.created_at >= w.wk and m.created_at < w.wk + interval '1 week') as active
    from w order by w.wk`);
  const events = await rows<Row>(db, sql`select action, created_at from audit_log where organization_id = ${orgId} and action not like 'auth.%' order by created_at desc limit 15`);
  return {
    roles: roles.map((r) => ({ role: String(r.role), n: num(r.n) })),
    channels: channels.map((c) => ({ name: String(c.name ?? ""), private: c.kind === "private", members: num(c.members), messages30d: num(c.messages_30d) })),
    projects: projects.map((p) => ({ name: String(p.name), tasks: num(p.tasks), done: num(p.done) })),
    weekly: weekly.map((w) => ({ week: String(w.week), messages: num(w.messages), active: num(w.active) })),
    events: events.map((e) => ({ action: String(e.action), at: new Date(String(e.created_at)) })),
  };
}
