import Link from "next/link";
import { and, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { can, getDb, schema } from "@connect/db";
import { ActionButton } from "@/components/action-form";
import { TwoFactorSetup } from "@/components/two-factor-setup";
import { card } from "@/components/ui";
import { requireOrg } from "@/lib/session";
import { revokeMyOtherSessions, revokeMySession } from "../people-actions";
import { RequireTwoFactorToggle, SessionTimeout } from "./require-toggle";

export const dynamic = "force-dynamic";

/** "Chrome on macOS" from a user agent (good enough for a sessions list). */
function device(ua: string | null) {
  if (!ua) return "Unknown device";
  if (/expo|okhttp|CFNetwork|Connect\//i.test(ua)) return /android|okhttp/i.test(ua) ? "Phone app (Android)" : "Phone app (iPhone)";
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Windows/.test(ua) ? "Windows" : /iPhone|iPad/.test(ua) ? "iPhone" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}
const when = (d: Date) => d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

export default async function SecurityPage() {
  const { org, role, user, session } = await requireOrg({ allowMissing2fa: true });
  const db = getDb();
  const admin = can(role, "security.manage");
  const [sessions, pw, settings, missing] = await Promise.all([
    db.select().from(schema.sessions).where(eq(schema.sessions.userId, user.id)).orderBy(desc(schema.sessions.updatedAt)),
    db.query.accounts.findFirst({ where: and(eq(schema.accounts.userId, user.id), eq(schema.accounts.providerId, "credential"), isNotNull(schema.accounts.password)), columns: { id: true } }),
    db.query.orgSettings.findFirst({ where: eq(schema.orgSettings.organizationId, org.id), columns: { require2fa: true, sessionTimeoutDays: true } }),
    admin
      ? db
          .select({ n: sql<number>`count(*)::int` })
          .from(schema.members)
          .innerJoin(schema.users, eq(schema.users.id, schema.members.userId))
          .where(and(eq(schema.members.organizationId, org.id), isNull(schema.members.deactivatedAt), sql`coalesce(${schema.users.twoFactorEnabled}, false) = false`))
      : Promise.resolve([{ n: 0 }]),
  ]);
  const live = sessions.filter((s) => s.expiresAt.getTime() > Date.now());
  const td = "px-4 py-2.5 border-t border-border";

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-[22px] leading-7 font-bold">Security</h1>

      <section className={`${card} p-4`}>
        <h2 className="pb-1 text-[18px] font-bold">Two-step sign-in (2FA)</h2>
        {settings?.require2fa && !user.twoFactorEnabled && <p className="mb-2 text-[13px] font-semibold text-warning">{org.name} requires this — set it up to keep using Connect.</p>}
        <TwoFactorSetup enabled={Boolean(user.twoFactorEnabled)} hasPassword={Boolean(pw)} />
        <p className="mt-3 text-[12px] text-text2">Google and Microsoft sign-ins use that account’s own 2-step check. The phone app asks for the code too.</p>
      </section>

      <section className={`${card} overflow-hidden`}>
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 pb-2">
          <h2 className="text-[18px] font-bold">Where you’re signed in ({live.length})</h2>
          {live.length > 1 && <ActionButton action={revokeMyOtherSessions} label="Sign out all other devices" confirm="Sign out of every other browser and phone?" />}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[14px]">
            <thead><tr className="text-left text-[12px] text-muted"><th className="px-4 py-2">Device</th><th className="px-4 py-2">IP address</th><th className="px-4 py-2">Signed in</th><th className="px-4 py-2">Last seen</th><th className="px-4 py-2"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {live.map((s) => (
                <tr key={s.id}>
                  <td className={td}>{device(s.userAgent)}{s.id === session.id && <span className="ml-2 rounded-full bg-success-tint px-2 py-0.5 text-[12px] font-semibold text-success">This device</span>}</td>
                  <td className={`${td} font-mono text-[13px] text-text2`}>{s.ipAddress ?? "—"}</td>
                  <td className={`${td} whitespace-nowrap text-text2`}>{when(s.createdAt)}</td>
                  <td className={`${td} whitespace-nowrap text-text2`}>{when(s.updatedAt)}</td>
                  <td className={`${td} text-right`}>{s.id !== session.id && <ActionButton action={revokeMySession.bind(null, s.id)} label="Sign out" />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {admin && (
        <section className={`${card} p-4`}>
          <h2 className="pb-1 text-[18px] font-bold">Organisation · admins only</h2>
          <RequireTwoFactorToggle on={Boolean(settings?.require2fa)} missing={missing[0]?.n ?? 0} meReady={Boolean(user.twoFactorEnabled)} />
          <div className="mt-2 border-t border-border pt-2">
            <SessionTimeout days={settings?.sessionTimeoutDays ?? 30} />
          </div>
          <p className="mt-4 text-[13px] text-text2">
            IP ranges are in <Link href="/settings/access" className="font-semibold text-brand-text">Access (IP)</Link>. Every admin and security action is in the <Link href="/settings/audit" className="font-semibold text-brand-text">Audit log</Link>. Single sign-on (SAML / OIDC) is planned for later.
          </p>
        </section>
      )}
    </div>
  );
}
