import Link from "next/link";
import { and, asc, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { can, getDb, schema, withOrg } from "@connect/db";
import { ActionButton } from "@/components/action-form";
import { TwoFactorSetup } from "@/components/two-factor-setup";
import { card } from "@/components/ui";
import { requireOrg } from "@/lib/session";
import { revokeMyOtherSessions, revokeMySession } from "../people-actions";
import { auditEntries } from "@/lib/audit";
import { Icon } from "@/components/icons";
import { PageHead, Section, SRow } from "@/components/settings-ui";
import { deviceLabel } from "../device-label";
import { RequireTwoFactorToggle, SessionTimeout } from "./require-toggle";
import { getTimePrefs } from "@/lib/time-prefs";
import { getUserTz } from "../user-tz";
import { fmtDateTime, type Clock } from "@/lib/time-format";

export const dynamic = "force-dynamic";

const when = (d: Date, clock: Clock, tz: string) => fmtDateTime(d, clock, { day: "numeric", month: "short" }, tz);

export default async function SecurityPage() {
  const { org, role, user, session } = await requireOrg({ allowMissing2fa: true });
  const { clock } = await getTimePrefs(user.id);
  const tz = await getUserTz(user.id);
  const db = getDb();
  const admin = can(role, "security.manage");
  const [sessions, pw, settings, missing, ipRules, recent] = await Promise.all([
    db.select().from(schema.sessions).where(eq(schema.sessions.userId, user.id)).orderBy(desc(schema.sessions.updatedAt)),
    db.query.accounts.findFirst({ where: and(eq(schema.accounts.userId, user.id), eq(schema.accounts.providerId, "credential"), isNotNull(schema.accounts.password)), columns: { id: true } }),
    db.query.orgSettings.findFirst({ where: eq(schema.orgSettings.organizationId, org.id), columns: { require2fa: true, sessionTimeoutDays: true, ipMode: true } }),
    admin
      ? db
          .select({ n: sql<number>`count(*)::int` })
          .from(schema.members)
          .innerJoin(schema.users, eq(schema.users.id, schema.members.userId))
          .where(and(eq(schema.members.organizationId, org.id), isNull(schema.members.deactivatedAt), sql`coalesce(${schema.users.twoFactorEnabled}, false) = false`))
      : Promise.resolve([{ n: 0 }]),
    admin ? withOrg(org.id, (tx) => tx.select().from(schema.ipRules).where(eq(schema.ipRules.organizationId, org.id)).orderBy(asc(schema.ipRules.kind), asc(schema.ipRules.createdAt))) : Promise.resolve([]),
    admin ? auditEntries(org.id, { days: 30 }, 5) : Promise.resolve([]),
  ]);
  const live = sessions.filter((s) => s.expiresAt.getTime() > Date.now());
  const td = "px-4 py-2.5 border-t border-border";

  const ipOn = settings?.ipMode;
  return (
    <div className="flex flex-col gap-4">
      <PageHead title="Security" subtitle={admin ? "Your sign-in, plus organisation-wide rules (admins only)" : "Your sign-in and devices"} />

      {admin && (
        <div className="flex flex-col gap-4 lg:flex-row">
          <Section className="flex-1" title="Two-factor authentication">
            <RequireTwoFactorToggle on={Boolean(settings?.require2fa)} missing={missing[0]?.n ?? 0} meReady={Boolean(user.twoFactorEnabled)} />
            <SRow label="Allowed methods" last>
              <span className="text-[13px] font-semibold">Authenticator app</span>
            </SRow>
          </Section>
          <Section className="flex-1" title="Sessions">
            <SessionTimeout days={settings?.sessionTimeoutDays ?? 30} />
          </Section>
        </div>
      )}

      {role === "owner" && (
        <Section title="Single sign-on (SSO)" desc="Let people sign in with your company’s identity provider — SAML or OIDC (Okta, Microsoft Entra ID, Google Workspace…)." right={<Link href="/settings/sso" className="text-[13px] font-semibold text-brand-text">Set up single sign-on</Link>} />
      )}

      <Section title="Your two-step sign-in (2FA)" desc="Google and Microsoft sign-ins use that account’s own 2-step check. The phone app asks for the code too.">
        {settings?.require2fa && !user.twoFactorEnabled && <p className="mb-2 text-[13px] font-semibold text-warning">{org.name} requires this — set it up to keep using JD Connect.</p>}
        <div className="mt-2"><TwoFactorSetup enabled={Boolean(user.twoFactorEnabled)} hasPassword={Boolean(pw)} /></div>
      </Section>

      <Section title={`Where you’re signed in (${live.length})`} right={live.length > 1 ? <ActionButton action={revokeMyOtherSessions} label="Sign out all other devices" confirm="Sign out of every other browser and phone?" /> : undefined}>
        <div className="-mx-[22px] mt-2 overflow-x-auto">
          <table className="w-full text-[14px]">
            <thead><tr className="text-left text-[12px] text-muted"><th className="px-[22px] py-2">Device</th><th className="px-4 py-2">IP address</th><th className="px-4 py-2">Signed in</th><th className="px-4 py-2">Last seen</th><th className="px-4 py-2"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {live.map((s) => (
                <tr key={s.id}>
                  <td className={`${td} pl-[22px]`}>{deviceLabel(s.userAgent)}{s.id === session.id && <span className="ml-2 rounded-full bg-success-tint px-2 py-0.5 text-[12px] font-semibold text-success">This device</span>}</td>
                  <td className={`${td} font-mono text-[13px] text-text2`}>{s.ipAddress ?? "—"}</td>
                  <td className={`${td} whitespace-nowrap text-text2`}>{when(s.createdAt, clock, tz)}</td>
                  <td className={`${td} whitespace-nowrap text-text2`}>{when(s.updatedAt, clock, tz)}</td>
                  <td className={`${td} text-right`}>{s.id !== session.id && <ActionButton action={revokeMySession.bind(null, s.id)} label="Sign out" />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      {admin && (
        <Section title="Allowed IP ranges" desc={ipOn === "allowlist" ? "Only these networks can open JD Connect (block rules always apply)." : "Off — people can sign in from anywhere. Block rules still apply."} right={<Link href="/settings/access" className="text-[13px] font-semibold text-brand-text">Manage networks</Link>}>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {ipRules.map((r) => (
              <span key={r.id} title={`${r.kind === "block" ? "Block" : "Allow"}${r.label ? ` · ${r.label}` : ""}${r.enabled ? "" : " · paused"}`} className={`tnum inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 font-mono text-[12px] ${r.kind === "block" ? "bg-danger-tint text-danger" : "bg-hover"} ${r.enabled ? "" : "opacity-50"}`}>
                {r.kind === "block" && <Icon name="slash" size={12} />}{r.cidr}
              </span>
            ))}
            <Link href="/settings/access" className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[12px] font-semibold text-text2 shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover"><Icon name="plus" size={13} />Add range</Link>
          </div>
          <p className="mt-2.5 text-[12px] text-muted">Applies to web, desktop and the phone app. Owners can always sign in.</p>
        </Section>
      )}

      {admin && (
        <Section title="Audit log" desc="Every admin and security-relevant action. Entries can’t be edited or deleted." right={<Link href="/settings/audit" className="text-[13px] font-semibold text-brand-text">Full audit log</Link>}>
          <div className="-mx-[22px] mt-2 overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead><tr className="text-left text-[12px] text-muted"><th className="px-[22px] py-2">Who</th><th className="px-4 py-2">Action</th><th className="px-4 py-2">Target</th><th className="px-4 py-2">IP address</th><th className="px-4 py-2">When</th></tr></thead>
              <tbody>
                {recent.map((r) => (
                  <tr key={r.id}>
                    <td className={`${td} pl-[22px]`}>{r.actorName || r.actorEmail || "System"}</td>
                    <td className={`${td} font-semibold`}>{r.label}</td>
                    <td className={`${td} text-text2`}>{r.target}</td>
                    <td className={`${td} font-mono text-[12px] text-text2`}>{r.ip ?? "—"}</td>
                    <td className={`${td} whitespace-nowrap text-text2 tnum`}>{when(r.at, clock, tz)}</td>
                  </tr>
                ))}
                {recent.length === 0 && <tr><td className={`${td} pl-[22px] text-muted`} colSpan={5}>Nothing in the last 30 days.</td></tr>}
              </tbody>
            </table>
          </div>
        </Section>
      )}
    </div>
  );
}
